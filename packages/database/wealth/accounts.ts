import "server-only";

import { recordHref } from "@repo/shared/records/links";
import type { BankAccount } from "@repo/shared/wealth/types";
import { type DatabaseReader, queryDtoPage, sql } from "../drizzle/query";
import { fromMinorUnits } from "../money";
import { collectRows, DomainError, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Json, Tables } from "../types/supabase";
import { accountDisplayName } from "./account-name";
import { parseBankLoanTerms } from "./loan-terms";

const ACCOUNT_ID_BATCH_SIZE = 100;
const MAX_ACCOUNT_ROWS = 10_000;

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
export const readBankAccountContext = async (
    userId: string,
    db?: DatabaseReader,
    accountIds?: string | readonly string[],
    signal?: AbortSignal,
): Promise<BankAccountContext> => {
    const context: BankAccountContext = {
        accounts: [],
        detailsByAccount: new Map(),
    };
    if (Array.isArray(accountIds) && !accountIds.length) return context;

    const client = db ?? (await createDatabaseClient());
    const ids =
        typeof accountIds === "string" || accountIds === undefined
            ? accountIds
            : [...new Set(accountIds)];
    const batches: (string | string[] | undefined)[] = [];
    if (typeof ids === "string" || ids === undefined) batches.push(ids);
    else {
        for (
            let offset = 0;
            offset < ids.length;
            offset += ACCOUNT_ID_BATCH_SIZE
        )
            batches.push(ids.slice(offset, offset + ACCOUNT_ID_BATCH_SIZE));
    }

    // Scope each batch to both the account owner and the linked bank connection owner
    for (const batch of batches) {
        const accounts = await collectRows((from, to) => {
            return queryDtoPage<
                Pick<
                    Tables<"redbark_account">,
                    | "id"
                    | "name"
                    | "nickname"
                    | "type"
                    | "currency"
                    | "institution_name"
                    | "account_number"
                    | "institution_logo"
                    | "user_redbark_id"
                > & {
                    user_redbark: Pick<Tables<"user_redbark">, "user">;
                    redbark_balance: Pick<
                        Tables<"redbark_balance">,
                        | "current_amount"
                        | "currency"
                        | "freshness"
                        | "observed_at"
                        | "deleted_at"
                    > | null;
                    redbark_account_details:
                        | (Pick<
                              Tables<"redbark_account_details">,
                              "observed_at" | "deleted_at"
                          > & {
                              loan_details: Tables<"redbark_account_details">["payload"];
                              lending_rate: Tables<"redbark_account_details">["payload"];
                              lending_rates: Tables<"redbark_account_details">["payload"];
                          })
                        | null;
                }
            >(
                client,
                sql`select t."id", t."name", t."nickname", t."type", t."currency", t."institution_name", t."account_number", t."institution_logo", t."user_redbark_id", case when "user_redbark".id is null then null else (select row_to_json(j) from (select "user_redbark"."user") j) end as "user_redbark", case when "redbark_balance".id is null then null else (select row_to_json(j) from (select "redbark_balance"."current_amount", "redbark_balance"."currency", "redbark_balance"."freshness", "redbark_balance"."observed_at", "redbark_balance"."deleted_at") j) end as "redbark_balance", case when "redbark_account_details".id is null then null else (select row_to_json(j) from (select "redbark_account_details"."payload" -> 'loan_details' as "loan_details", "redbark_account_details"."payload" -> 'lending_rate' as "lending_rate", "redbark_account_details"."payload" -> 'lending_rates' as "lending_rates", "redbark_account_details"."observed_at", "redbark_account_details"."deleted_at") j) end as "redbark_account_details" from stash.redbark_account t join stash."user_redbark" "user_redbark" on t.user_redbark_id = user_redbark.id left join stash."redbark_balance" "redbark_balance" on t.id = redbark_balance.account_id and t.user_redbark_id = redbark_balance.user_redbark_id left join stash."redbark_account_details" "redbark_account_details" on t.id = redbark_account_details.account_id and t.user_redbark_id = redbark_account_details.user_redbark_id where t."user"=${userId} and user_redbark."user"=${userId} and t.deleted_at is null ${typeof batch === "string" ? sql`and t.id=${batch}` : batch === undefined ? sql`` : sql`and t.id=any(${sql.param(batch)})`} order by t.id desc`,
                {
                    offset: from,
                    limit: to - from + 1,
                    signal: queryTimeout(signal),
                },
            );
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

            // Archived observations can no longer supply balances or loan terms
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
        if (context.accounts.length > MAX_ACCOUNT_ROWS)
            throw new DomainError(
                "Too many records for this view. Narrow the date range or archive old records",
                422,
            );
    }

    // Restore descending account order after combining independent ID batches
    if (batches.length > 1)
        context.accounts.sort((a, b) => b.id.localeCompare(a.id));

    return context;
};

/** Read every active selector choice, one account, or only accounts referenced by the requested records. */
export const readBankAccounts = async (
    userId: string,
    db?: DatabaseClient,
    accountIds?: string | readonly string[],
    signal?: AbortSignal,
): Promise<BankAccount[]> =>
    (await readBankAccountContext(userId, db, accountIds, signal)).accounts;
