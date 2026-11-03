import "server-only";

import type {
    IncomeRuleInput,
    IncomeSource,
    IncomeTarget,
} from "@repo/shared/income/types";
import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";

/** Linked records must belong to the authenticated owner even with a service connection. */
export async function checkBankAccount(
    sql: Transaction,
    user: string,
    id: string | null,
    currency?: string,
) {
    if (!id) return;
    const account = requireRow(
        await sql<
            { currency: string | null }[]
        >`select a.currency from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where a.id=${id} and a."user"=${user} and a.deleted_at is null`,
        "Bank account is unavailable",
    );
    if (currency && account.currency?.toUpperCase() !== currency)
        throw new DomainError("Bank account uses another currency");
}
export async function checkTarget(
    sql: Transaction,
    user: string,
    target: IncomeTarget,
    receipt?: {
        provider: "bank" | "stripe";
        account: string;
        currency: string | null;
    },
) {
    if (target.type === "ignore" || target.type === "transfer") return;
    const rows =
        target.type === "employment"
            ? await sql<
                  { currency: string; account: string | null }[]
              >`select upper(pay_currency) as currency,linked_pay_account as account from stash.employment where id=${target.id} and "user"=${user}`
            : await sql<
                  { currency: string; account: string | null }[]
              >`select currency,linked_account as account from stash.rental_income where id=${target.id} and "user"=${user}`;
    const row = requireRow(rows, "Income target is unavailable");
    if (
        receipt &&
        (row.currency !== receipt.currency ||
            (receipt.provider === "bank" &&
                row.account !== null &&
                row.account !== receipt.account))
    )
        throw new DomainError(
            "Income target currency or account does not match the receipt",
        );
}
export async function checkRule(
    sql: Transaction,
    user: string,
    rule: IncomeRuleInput,
) {
    await checkTarget(sql, user, rule.target);
    if (rule.provider === "stripe") {
        if (rule.connectionId)
            requireRow(
                await sql`select id from stash.stripe_connection where "user"=${user} and id::text=${rule.connectionId}`,
                "Provider scope is unavailable",
            );
        if (rule.accountId)
            requireRow(
                await sql`select id from stash.stripe_connection where "user"=${user} and id=${rule.accountId} and (${rule.connectionId}::text is null or id::text=${rule.connectionId}) limit 1`,
                "Provider scope is unavailable",
            );
    } else {
        if (rule.connectionId)
            requireRow(
                await sql`select id from stash.user_redbark where "user"=${user} and id=${rule.connectionId}`,
                "Provider scope is unavailable",
            );
        if (rule.accountId) {
            requireRow(
                await sql`select id from stash.redbark_account where "user"=${user} and id=${rule.accountId} and (${rule.connectionId}::text is null or user_redbark_id=${rule.connectionId})`,
                "Provider scope is unavailable",
            );
            await checkBankAccount(sql, user, rule.accountId);
        }
    }
}
export async function checkReceipt(
    sql: Transaction,
    user: string,
    source: IncomeSource,
) {
    const rows =
        source.provider === "bank"
            ? await sql<
                  { currency: string | null }[]
              >`select upper(t.currency) as currency from stash.redbark_transaction t join stash.redbark_account a on a.id=t.account_id and a.user_redbark_id=t.user_redbark_id join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user" where a."user"=${user} and t.user_redbark_id=${source.connectionId} and t.account_id=${source.accountId} and t.id=${source.transactionId} and a.deleted_at is null and t.deleted_at is null and t.status='posted' and t.amount<>0`
            : await sql<
                  { currency: string | null }[]
              >`select currency from stash.stripe_transaction where "user"=${user} and connection_id::text=${source.connectionId} and id=${source.transactionId} and status='available'`;

    return requireRow(rows, "Receipt is unavailable");
}
