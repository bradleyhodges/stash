import "server-only";
import { fromMinorUnits } from "../money";
import { collectRows, queryTimeout } from "../query";
import { recordHref } from "../records/links";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { accountDisplayName } from "./account-name";
import { parseBankLoanTerms } from "./loan-terms";
import type { BankAccount } from "./types";

/** Accounts page source. Add cached institution/account display fields here, not in SQL RPCs. */
export async function readBankAccounts(
    userId: string,
    db?: SupabaseClient,
    accountId?: string,
): Promise<BankAccount[]> {
    const client = db ?? (await createSupabaseServiceClient());
    const accounts = await collectRows((from, to) => {
        const query = client
            .from("redbark_account")
            .select(
                "id,name,nickname,type,currency,institution_name,account_number,institution_logo,user_redbark_id,user_redbark!redbark_account_owner_fkey!inner(user),redbark_balance!redbark_balance_user_redbark_id_account_id_fkey(current_amount,currency,freshness,observed_at,deleted_at),redbark_account_details!redbark_account_details_user_redbark_id_account_id_fkey(payload,observed_at,deleted_at)",
            )
            .eq("user", userId)
            .eq("user_redbark.user", userId)
            .is("deleted_at", null)
            .order("id", { ascending: false })
            .range(from, to);
        return (
            accountId === undefined ? query : query.eq("id", accountId)
        ).abortSignal(queryTimeout());
    });
    return accounts.map((row) => {
        const balance = row.redbark_balance?.deleted_at
            ? null
            : row.redbark_balance;
        const currency = (
            balance?.currency ??
            row.currency ??
            "UNKNOWN"
        ).toUpperCase();
        return {
            id: row.id,
            href: recordHref("account", row.id),
            name: accountDisplayName(row),
            bankName: row.name ?? "Bank account",
            nickname: row.nickname,
            type: row.type ?? "unknown",
            number: row.account_number ?? null,
            currency,
            balance: fromMinorUnits(balance?.current_amount ?? null, currency),
            institution: row.institution_name,
            institutionLogo: row.institution_logo,
            freshness: balance?.freshness ?? null,
            observedAt: balance?.observed_at ?? null,
            loanTerms: row.redbark_account_details?.deleted_at
                ? null
                : parseBankLoanTerms(
                      row.redbark_account_details?.payload,
                      row.redbark_account_details?.observed_at ?? null,
                  ),
        };
    });
}
