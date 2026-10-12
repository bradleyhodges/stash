import "server-only";
import { collectRows, queryTimeout } from "../query";
import { recordHref } from "../records/links";
import { createSupabaseServiceClient } from "../server";
import { readBankAccounts } from "./accounts";
import { liabilityDto } from "./read";

/** Lightweight owned options, independent of the portfolio's current page. */
export async function readAssetBudgetOptions(user: string) {
    const db = await createSupabaseServiceClient();
    const signal = queryTimeout();
    const rows = await collectRows(
        (from, to) =>
            db
                .from("budget")
                .select("id,name,currency")
                .eq("user", user)
                .eq("direction", "expense")
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(signal),
        2000,
    );
    return rows.map((row) => ({ ...row, href: recordHref("budget", row.id) }));
}

/** All active loan choices, including splits outside the current portfolio page. */
export async function readAssetLoanOptions(user: string) {
    const db = await createSupabaseServiceClient();
    const signal = queryTimeout();
    const [rows, accounts] = await Promise.all([
        collectRows(
            (from, to) =>
                db
                    .from("liability")
                    .select("*")
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(signal),
            2000,
        ),
        readBankAccounts(user, db),
    ]);
    return rows.map((row) => liabilityDto(row, accounts));
}
