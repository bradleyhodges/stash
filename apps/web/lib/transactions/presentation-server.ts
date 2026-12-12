import "server-only";

import {
    isBillCharge,
    isBookedBillTransaction,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import { readBillMatchingProjection } from "@repo/database/budget-matching/read";
import type { DatabaseClient } from "@repo/database/drizzle/client";
import { receiptDate, sourceKey } from "@repo/database/income/matching";
import { incomeContext } from "@repo/database/income/read";
import { classifyIncomeCandidates } from "@repo/database/income/receipts";
import { billTransactionKey } from "@repo/shared/budget-matching/types";
import { toPublicId } from "@repo/shared/records/identifiers";
import { recordLink } from "@repo/shared/records/links";

import {
    type TransferAccount,
    transactionKey,
    transferCounterpart,
    transferPresentation,
} from "./presentation";
import type { Transaction } from "./types";

/**
 * Gives matched bills and verified income or transfer sources linked titles.
 *
 * @param db - The database client for income lookups.
 * @param user - The owner of the bank transactions and matching rules.
 * @param rows - The transaction page or selected details to decorate.
 * @param accounts - The owner's accounts available for transfer presentation.
 * @param counterparts - Confirmed receiving or sending accounts from the feed.
 *
 * @returns The original transactions with linked titles for resolved sources.
 */
export const presentTransactions = async (
    db: DatabaseClient,
    user: string,
    rows: Transaction[],
    accounts: TransferAccount[],
    counterparts: ReadonlyMap<string, TransferAccount> = new Map(),
): Promise<Transaction[]> => {
    // Outgoing transfers and incoming credits can both provide a booked bill payment
    const billDates = rows
        .filter(isBookedBillTransaction)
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
                !counterparts.has(transactionKey(r)) &&
                !billProjection?.links.has(
                    billTransactionKey(transactionIdentity(r)),
                ),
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
        // A transfer that paid a bill links to the expense while retaining its bank identity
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
        if (bill && source) {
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
};
