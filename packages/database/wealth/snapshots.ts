import "server-only";
import { fromMinorUnits } from "../money";
import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";
import type { Tables } from "../types/supabase";
import { accountDisplayName } from "./account-name";
import { parseBankLoanTerms } from "./loan-terms";
import { portfolioFromRows } from "./read";
import { wealthToday } from "./reporting-date";
import { snapshotDetails } from "./snapshot-details";
import { calculateWealthSummary } from "./summary";

export { wealthToday } from "./reporting-date";

/** Read the portfolio on the same PostgreSQL transaction as its snapshot write. */
export async function captureSnapshot(
    sql: Transaction,
    user: string,
    date: string,
    options: { automatic?: boolean; now?: Date } = {},
) {
    const now = options.now ?? new Date();
    if (date !== wealthToday(now))
        throw new DomainError("Current snapshots must use today");
    const monthly = options.automatic && date.endsWith("-01");
    const [existing] = await sql<{ id: string; has_details: boolean }[]>`
        select id,details is not null as has_details from public.wealth_snapshot
        where "user"=${user} and date=${date}::date and currency='AUD'`;
    if (existing && (!monthly || existing.has_details)) return existing.id;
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
                    details: Tables<"redbark_account_details"> | null;
                }[]
            >`select to_jsonb(a) as account,to_jsonb(b) as balance,to_jsonb(d) as details from public.redbark_account a
            join public.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user"
            left join public.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
            left join public.redbark_account_details d on d.account_id=a.id and d.user_redbark_id=u.id and d.deleted_at is null
            where a."user"=${user} and a.deleted_at is null order by a.id limit 10001`,
        ]);
    if (bank.length > 10000)
        throw new DomainError(
            "Portfolio exceeds the snapshot record limit",
            422,
        );
    const accounts = bank.map(({ account: a, balance: b, details: d }) => {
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
            loanTerms: parseBankLoanTerms(d?.payload, d?.observed_at ?? null),
        };
    });
    const portfolio = portfolioFromRows(
        properties,
        vehicles,
        others,
        liabilities,
        accounts,
        holdings,
        supers,
    );
    const summary = calculateWealthSummary(portfolio, now);
    const details = monthly ? snapshotDetails(portfolio) : null;
    const values = {
        assets: summary.assets,
        liabilities: summary.liabilities,
        super: summary.super,
        excluded_currencies: summary.excludedCurrencies,
        incomplete: summary.incomplete,
        capture_kind: monthly
            ? "monthly"
            : options.automatic
              ? "daily"
              : "manual",
        details: details ? sql.json(details) : null,
        created_at: now.toISOString(),
    };
    const [saved] = await sql<
        { id: string }[]
    >`insert into public.wealth_snapshot ${sql({ ...values, user, date })}
        on conflict("user",date,currency) do update set ${sql(values)}
        where wealth_snapshot.details is null and excluded.details is not null returning id`;
    return (
        saved?.id ??
        requireRow(
            await sql<{ id: string }[]>`
        select id from public.wealth_snapshot where "user"=${user} and date=${date}::date and currency='AUD'`,
        ).id
    );
}
