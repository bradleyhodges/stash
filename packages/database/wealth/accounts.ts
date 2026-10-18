import "server-only";
import { fromMinorUnits } from "../money";
import { collectRows, DomainError, queryTimeout } from "../query";
import { recordHref } from "../records/links";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import type { Json } from "../types/supabase";
import { accountDisplayName } from "./account-name";
import { parseBankLoanTerms } from "./loan-terms";
import type { BankAccount } from "./types";

interface BankAccountContext {
    accounts: BankAccount[];
    detailsByAccount: Map<
        string,
        {
            payload: {
                loan_details: Json;
                lending_rate: Json;
                lending_rates: Json;
            };
            observedAt: string | null;
        }
    >;
}

/** Project bank terms once for account display and calculations that need the provider's loan fields. */
export async function readBankAccountContext(
    userId: string,
    db?: SupabaseClient,
    accountIds?: string | readonly string[],
    signal?: AbortSignal,
): Promise<BankAccountContext> {
    const context: BankAccountContext = {
        accounts: [],
        detailsByAccount: new Map(),
    };
    if (Array.isArray(accountIds) && !accountIds.length) return context;
    const client = db ?? (await createSupabaseServiceClient());
    const ids =
        typeof accountIds === "string" || accountIds === undefined
            ? accountIds
            : [...new Set(accountIds)];
    const batches: (string | string[] | undefined)[] = [];
    if (typeof ids === "string" || ids === undefined) batches.push(ids);
    else {
        for (let offset = 0; offset < ids.length; offset += 100)
            batches.push(ids.slice(offset, offset + 100));
    }
    for (const batch of batches) {
        const accounts = await collectRows((from, to) => {
            const query = client
                .from("redbark_account")
                .select(
                    "id,name,nickname,type,currency,institution_name,account_number,institution_logo,user_redbark_id,user_redbark!redbark_account_owner_fkey!inner(user),redbark_balance!redbark_balance_user_redbark_id_account_id_fkey(current_amount,currency,freshness,observed_at,deleted_at),redbark_account_details!redbark_account_details_user_redbark_id_account_id_fkey(loan_details:payload->loan_details,lending_rate:payload->lending_rate,lending_rates:payload->lending_rates,observed_at,deleted_at)",
                )
                .eq("user", userId)
                .eq("user_redbark.user", userId)
                .is("deleted_at", null)
                .order("id", { ascending: false })
                .range(from, to);
            const filtered =
                typeof batch === "string"
                    ? query.eq("id", batch)
                    : batch === undefined
                      ? query
                      : query.in("id", batch);
            return filtered.abortSignal(queryTimeout(signal));
        });
        for (const row of accounts) {
            const balance = row.redbark_balance?.deleted_at
                ? null
                : row.redbark_balance;
            const currency = (
                balance?.currency ??
                row.currency ??
                "UNKNOWN"
            ).toUpperCase();
            const details = row.redbark_account_details;
            const payload =
                details && !details.deleted_at
                    ? {
                          loan_details: details.loan_details,
                          lending_rate: details.lending_rate,
                          lending_rates: details.lending_rates,
                      }
                    : null;
            if (payload && details)
                context.detailsByAccount.set(row.id, {
                    payload,
                    observedAt: details.observed_at,
                });
            context.accounts.push({
                id: row.id,
                href: recordHref("account", row.id),
                name: accountDisplayName(row),
                bankName: row.name ?? "Bank account",
                nickname: row.nickname,
                type: row.type ?? "unknown",
                number: row.account_number ?? null,
                currency,
                balance: fromMinorUnits(
                    balance?.current_amount ?? null,
                    currency,
                ),
                institution: row.institution_name,
                institutionLogo: row.institution_logo,
                freshness: balance?.freshness ?? null,
                observedAt: balance?.observed_at ?? null,
                loanTerms: parseBankLoanTerms(
                    payload,
                    details?.observed_at ?? null,
                ),
            });
        }
        if (context.accounts.length > 10000)
            throw new DomainError(
                "Too many records for this view. Narrow the date range or archive old records",
                422,
            );
    }
    if (batches.length > 1)
        context.accounts.sort((a, b) => b.id.localeCompare(a.id));
    return context;
}

/** Read every active selector choice, one account, or only accounts referenced by the requested records. */
export async function readBankAccounts(
    userId: string,
    db?: SupabaseClient,
    accountIds?: string | readonly string[],
    signal?: AbortSignal,
): Promise<BankAccount[]> {
    return (await readBankAccountContext(userId, db, accountIds, signal))
        .accounts;
}
