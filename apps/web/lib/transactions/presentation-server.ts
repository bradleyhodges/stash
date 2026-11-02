import "server-only";

import {
    isBillCharge,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import { readBillMatchingProjection } from "@repo/database/budget-matching/read";
import { billTransactionKey } from "@repo/database/budget-matching/types";
import type { DatabaseClient } from "@repo/database/drizzle/client";
import { receiptDate, sourceKey } from "@repo/database/income/matching";
import { incomeContext } from "@repo/database/income/read";
import { classifyIncomeCandidates } from "@repo/database/income/receipts";
import { toPublicId } from "@repo/database/records/identifiers";
import { recordLink } from "@repo/database/records/links";

import {
    type TransferAccount,
    transactionKey,
    transferCounterpart,
    transferPresentation,
} from "./presentation";
import type { Transaction } from "./types";

/** Decorates a page using owned source records, never provider guesses or page-local pairing. */
export async function presentTransactions(
    db: DatabaseClient,
    user: string,
    rows: Transaction[],
    accounts: TransferAccount[],
    counterparts: ReadonlyMap<string, TransferAccount> = new Map(),
): Promise<Transaction[]> {
    const billDates = rows
        .filter(isBillCharge)
        .flatMap((r) => receiptDate(r.date) ?? [])
        .sort();
    const billProjection = billDates.length
        ? await readBillMatchingProjection(
              user,
              billDates[0],
              new Date(Date.parse(billDates[billDates.length - 1]) + 86400000)
                  .toISOString()
                  .slice(0, 10),
          )
        : null;
    const candidates = rows
        .flatMap((r) => {
            const date = receiptDate(r.date);

            return date ? [{ ...r, date }] : [];
        })
        .filter(
            (r) =>
                r.status === "posted" &&
                (r.amount ?? 0) > 0 &&
                !r.isTransfer &&
                !r.transfer &&
                !counterparts.has(transactionKey(r)),
        );
    const context = candidates.length ? await incomeContext(db, user) : null;
    const receipts = context
        ? await classifyIncomeCandidates(
              db,
              user,
              candidates.map((r) => ({
                  source: {
                      provider: "bank" as const,
                      connectionId: r.connectionId,
                      accountId: r.accountId,
                      transactionId: r.id,
                  },
                  providerAccount: r.accountId,
                  accountName: r.accountName,
                  date: r.date,
                  description: r.description,
                  customerId: null,
                  metadata: {},
                  currency: r.currency,
                  amount: r.amount,
                  fee: 0,
                  net: r.amount,
                  kind: "income" as const,
                  observedAt: "",
              })),
              context,
          )
        : [];
    const matched = new Map(receipts.map((r) => [sourceKey(r.source), r]));
    const transfers = rows.filter(
        (r) =>
            r.transfer ||
            counterparts.has(transactionKey(r)) ||
            r.isTransfer ||
            matched.get(
                sourceKey({
                    provider: "bank",
                    connectionId: r.connectionId,
                    accountId: r.accountId,
                    transactionId: r.id,
                }),
            )?.target?.type === "transfer",
    );
    const transferIds = new Set(transfers.map(transactionKey));

    return rows.map((row) => {
        if (transferIds.has(transactionKey(row))) {
            const counterpart =
                counterparts.get(transactionKey(row)) ??
                transferCounterpart({ ...row, reference: null }, [], accounts);
            const own = accounts.find(
                (a) =>
                    a.id === row.accountId &&
                    a.connectionId === row.connectionId,
            );

            return {
                ...row,
                presentation: transferPresentation(row, counterpart, own),
            };
        }
        const billKey = billTransactionKey(transactionIdentity(row));
        const assignment = billProjection?.assignments?.get(billKey);
        if (assignment && isBillCharge(row))
            return {
                ...row,
                presentation: {
                    label: `Payment for ${assignment.name}`,
                    kind: "bill" as const,
                    logo: null,
                    link: {
                        prefix: "Payment for",
                        name: assignment.name,
                        ...recordLink("budget", assignment.budgetId),
                    },
                },
            };
        const bill = billProjection?.links.get(billKey);
        const source =
            bill && billProjection?.sources.find((s) => s.rule.id === bill.id);
        if (bill && source && isBillCharge(row)) {
            const [kind, id] = bill.sourceKey.split(":");

            return {
                ...row,
                presentation: {
                    label: `Payment for ${source.name}`,
                    kind: "bill" as const,
                    logo: null,
                    link: {
                        prefix: "Payment for",
                        name: source.name,
                        ...recordLink(
                            kind === "budget" ? "budget" : "liability",
                            id,
                        ),
                    },
                },
            };
        }
        const target = matched.get(
            sourceKey({
                provider: "bank",
                connectionId: row.connectionId,
                accountId: row.accountId,
                transactionId: row.id,
            }),
        )?.target;
        if (target?.type === "employment") {
            const employment = context?.employmentDtos.find(
                (e) => e.id === target.id,
            );
            if (employment?.employerName)
                return {
                    ...row,
                    presentation: {
                        label: `Salary from ${employment.employerName}`,
                        kind: "salary" as const,
                        logoDomain: employment.employer?.domain ?? null,
                        link: {
                            prefix: "Salary from",
                            name: employment.employerName,
                            ...recordLink("employment", employment.id),
                        },
                        logo: employment.employerId
                            ? `/api/employers/${toPublicId("employer", employment.employerId)}/logo`
                            : null,
                    },
                };
        }
        if (target?.type === "rental") {
            const rental = context?.rentalDtos.find((r) => r.id === target.id);
            if (rental?.propertyName)
                return {
                    ...row,
                    presentation: {
                        label: `Rental income for ${rental.propertyName}`,
                        kind: "rental" as const,
                        link: {
                            prefix: "Rental income for",
                            name: rental.propertyName,
                            ...recordLink("property", rental.propertyId),
                        },
                        logo: null,
                    },
                };
        }

        return row;
    });
}
