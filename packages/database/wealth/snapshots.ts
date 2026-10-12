import "server-only";
import { fromMinorUnits } from "../money";
import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";
import type { Tables } from "../types/supabase";
import { accountDisplayName } from "./account-name";
import { portfolioFromRows } from "./read";
import { calculateWealthSummary } from "./summary";

/** Fixed reporting timezone preserves existing dated wealth history. */
export const wealthToday = (now = new Date()) =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: "Australia/Perth",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now);

/** Read the portfolio on the same PostgreSQL transaction as its snapshot write. */
export async function captureSnapshot(
    sql: Transaction,
    user: string,
    date: string,
) {
    if (date !== wealthToday())
        throw new DomainError("Current snapshots must use today");
    async function rows<
        T extends
            | "property"
            | "vehicle"
            | "other_asset"
            | "liability"
            | "holding"
            | "super_account",
    >(table: T) {
        const records = await sql<
            { row: Tables<T> }[]
        >`select to_jsonb(t) as row from ${sql(`public.${table}`)} t where "user"=${user} order by id limit 10001`;
        if (records.length > 10000)
            throw new DomainError(
                "Portfolio exceeds the snapshot record limit",
                422,
            );
        return records.map((r) => r.row);
    }
    const [properties, vehicles, others, liabilities, holdings, supers, bank] =
        await Promise.all([
            rows("property"),
            rows("vehicle"),
            rows("other_asset"),
            rows("liability"),
            rows("holding"),
            rows("super_account"),
            sql<
                {
                    account: Tables<"redbark_account">;
                    balance: Tables<"redbark_balance"> | null;
                }[]
            >`select to_jsonb(a) as account,to_jsonb(b) as balance from public.redbark_account a
            join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user"
            left join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
            where a."user"=${user} and a.deleted_at is null order by a.id limit 10001`,
        ]);
    if (bank.length > 10000)
        throw new DomainError(
            "Portfolio exceeds the snapshot record limit",
            422,
        );
    const accounts = bank.map(({ account: a, balance: b }) => {
        const currency = (b?.currency ?? a.currency ?? "UNKNOWN").toUpperCase();
        return {
            id: a.id,
            name: accountDisplayName(a),
            type: a.type ?? "unknown",
            number: a.account_number ?? null,
            currency,
            balance: fromMinorUnits(b?.current_amount ?? null, currency),
            institution: a.institution_name,
            institutionLogo: a.institution_logo,
            freshness: b?.freshness ?? null,
            observedAt: b?.observed_at ?? null,
        };
    });
    const summary = calculateWealthSummary(
        portfolioFromRows(
            properties,
            vehicles,
            others,
            liabilities,
            accounts,
            holdings,
            supers,
        ),
    );
    const values = {
        assets: summary.assets,
        liabilities: summary.liabilities,
        super: summary.super,
        excluded_currencies: summary.excludedCurrencies,
        incomplete: summary.incomplete,
    };
    return requireRow(
        await sql<
            { id: string }[]
        >`insert into public.wealth_snapshot ${sql({ ...values, user, date })} on conflict("user",date,currency) do update set ${sql(values)} returning id`,
    ).id;
}
