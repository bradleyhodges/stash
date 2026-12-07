import "server-only";

import { readReportingCurrencyInTransaction } from "../instance-config/currency";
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

const MAX_SNAPSHOT_RECORDS = 10_000;

type SnapshotTable =
    | "property"
    | "vehicle"
    | "other_asset"
    | "liability"
    | "holding"
    | "super_account";

/** Read the portfolio on the same PostgreSQL transaction as its snapshot write. */
export const captureSnapshot = async (
    sql: Transaction,
    user: string,
    date: string,
    options: { automatic?: boolean; now?: Date; currency?: string } = {},
): Promise<string> => {
    const now = options.now ?? new Date();
    if (date !== wealthToday(now))
        throw new DomainError("Current snapshots must use today");

    const monthly = options.automatic && date.endsWith("-01");
    const currency =
        options.currency ?? (await readReportingCurrencyInTransaction(sql));
    const [existing] = await sql<{ id: string; has_details: boolean }[]>`
        select id,details is not null as has_details from stash.wealth_snapshot
        where "user"=${user} and date=${date}::date and currency=${currency}`;

    // A monthly capture can add details to an existing snapshot for the same day
    if (existing && (!monthly || existing.has_details)) return existing.id;

    /** Reads one bounded table for the owner from the current snapshot. */
    const rows = async <T extends SnapshotTable>(
        table: T,
    ): Promise<Tables<T>[]> => {
        const records = await sql<
            { row: Tables<T> }[]
        >`select to_jsonb(t) as row from ${sql(`stash.${table}`)} t where "user"=${user} order by id limit 10001`;
        if (records.length > MAX_SNAPSHOT_RECORDS)
            throw new DomainError(
                "Portfolio exceeds the snapshot record limit",
                422,
            );

        return records.map((r) => r.row);
    };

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
            >`select to_jsonb(a) as account,to_jsonb(b) as balance,to_jsonb(d) as details from stash.redbark_account a
            join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user"
            left join stash.redbark_balance b on b.account_id=a.id and b.user_redbark_id=u.id and b.deleted_at is null
            left join stash.redbark_account_details d on d.account_id=a.id and d.user_redbark_id=u.id and d.deleted_at is null
            where a."user"=${user} and a.deleted_at is null order by a.id limit 10001`,
        ]);

    if (bank.length > MAX_SNAPSHOT_RECORDS)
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
    const summary = calculateWealthSummary(portfolio, now, currency);
    const details = monthly ? snapshotDetails(portfolio, currency) : null;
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

    // On conflict only a detailed capture can upgrade the persisted snapshot
    const [saved] = await sql<
        { id: string }[]
    >`insert into stash.wealth_snapshot ${sql({ ...values, user, date, currency })}
        on conflict("user",date,currency) do update set ${sql(values)}
        where wealth_snapshot.details is null and excluded.details is not null returning id`;

    return (
        saved?.id ??
        requireRow(
            await sql<{ id: string }[]>`
        select id from stash.wealth_snapshot where "user"=${user} and date=${date}::date and currency=${currency}`,
        ).id
    );
};
