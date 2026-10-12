import "server-only";
import {
    isBillCharge,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import { readBillMatchingProjection } from "@repo/database/budget-matching/read";
import { billTransactionKey } from "@repo/database/budget-matching/types";
import { receiptDate, sourceKey } from "@repo/database/income/matching";
import { incomeContext } from "@repo/database/income/read";
import { classifyIncomeCandidates } from "@repo/database/income/receipts";
import { collectRows, queryTimeout } from "@repo/database/query";
import type { SupabaseClient } from "@repo/database/server";
import { fromMinorUnits } from "./money";
import {
    type TransferAccount,
    type TransferRecord,
    transactionKey,
    transferCounterpart,
    transferPresentation,
} from "./presentation";
import type { Transaction } from "./types";

/** Decorates a page using owned source records, never provider guesses or page-local pairing. */
export async function presentTransactions(
    db: SupabaseClient,
    user: string,
    rows: Transaction[],
    accounts: TransferAccount[],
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
                r.status === "posted" && (r.amount ?? 0) > 0 && !r.isTransfer,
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
    const dates = transfers.flatMap((r) => receiptDate(r.date) ?? []).sort();
    let records: TransferRecord[] = [];
    if (dates.length) {
        const addDays = (date: string, n: number) =>
            new Date(Date.parse(date) + n * 86400000)
                .toISOString()
                .slice(0, 10);
        const nearby = await collectRows((from, to) =>
            db
                .from("redbark_transaction")
                .select(
                    "id,user_redbark_id,account_id,date,amount,currency,description,reference,redbark_account!redbark_transaction_user_redbark_id_account_id_fkey!inner(user,deleted_at),user_redbark!inner(user)",
                )
                .eq("redbark_account.user", user)
                .eq("user_redbark.user", user)
                .is("redbark_account.deleted_at", null)
                .is("deleted_at", null)
                .gte("date", addDays(dates[0], -3))
                .lt("date", addDays(dates[dates.length - 1], 4))
                .order("user_redbark_id")
                .order("account_id")
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout()),
        );
        records = nearby.map((r) => ({
            id: r.id,
            connectionId: r.user_redbark_id,
            accountId: r.account_id,
            date: receiptDate(r.date),
            amount: fromMinorUnits(r.amount, r.currency),
            currency: r.currency?.toUpperCase() ?? "XXX",
            description: r.description ?? "",
            reference: r.reference,
        }));
    }
    const byId = new Map(records.map((r) => [transactionKey(r), r]));
    const transferIds = new Set(transfers.map(transactionKey));
    return rows.map((row) => {
        if (transferIds.has(transactionKey(row))) {
            const record = byId.get(transactionKey(row));
            const counterpart = record
                ? transferCounterpart(record, records, accounts)
                : null;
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
        const bill = billProjection?.links.get(
            billTransactionKey(transactionIdentity(row)),
        );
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
                        href:
                            kind === "budget"
                                ? `/budget#${encodeURIComponent(`budget-${id}`)}`
                                : `/liabilities#${encodeURIComponent(`liability-${id}`)}`,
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
                        link: {
                            prefix: "Salary from",
                            name: employment.employerName,
                            href: `/income?section=employment#${encodeURIComponent(`employment-${employment.id}`)}`,
                        },
                        logo: employment.employerId
                            ? `/api/employers/${encodeURIComponent(employment.employerId)}/logo`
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
                            href: `/property#${encodeURIComponent(`property-${rental.propertyId}`)}`,
                        },
                        logo: null,
                    },
                };
        }
        return row;
    });
}
