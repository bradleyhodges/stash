import type { IncomeReceipt, RentalInput } from "@repo/shared/income/types";
import { queryResult, sql } from "../drizzle/query";
import { getInstanceConfig } from "../instance-config";
import { collectRows, queryData } from "../query";
import type { DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { receiptDate } from "./matching";
import type { RuleRow } from "./projections";

const MAX_COVERAGE_SOURCES = 1_000;

const MAX_SYNC_AGE_MS = 86_400_000;

type BankCoverageSource = Pick<
    Tables<"redbark_account">,
    "id" | "user_redbark_id" | "is_livemode" | "deleted_at"
> & {
    user_redbark: Pick<Tables<"user_redbark">, "user" | "last_synced_at">;
};

type StripeCoverageSource = Pick<
    Tables<"stripe_connection">,
    | "id"
    | "livemode"
    | "disabled_at"
    | "last_success_at"
    | "last_error_code"
    | "sync_cursor"
    | "sync_until"
>;

type RentalCoverageSources = {
    bank: BankCoverageSource[];
    stripe: StripeCoverageSource[];
    stripeEnabled: boolean;
};

/** Reads owner-scoped sync state for the providers used by tracked rentals. */
export const readRentalCoverageSources = async (
    db: DatabaseClient,
    user: string,
    providers: Set<string>,
    signal: AbortSignal,
): Promise<RentalCoverageSources> => {
    // A completed provider sync establishes freshness across cached transactions
    const [bank, stripe, preferences, config] = await Promise.all([
        providers.has("bank")
            ? collectRows(
                  (from, to) =>
                      queryResult<BankCoverageSource>(
                          db,
                          sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."user_redbark_id", t."is_livemode", t."deleted_at", case when "user_redbark".id is null then null else (select row_to_json(j) from (select "user_redbark"."user", "user_redbark"."last_synced_at") j) end as "user_redbark" from stash."redbark_account" t join stash."user_redbark" "user_redbark" on t.user_redbark_id = user_redbark.id where t."user" = ${user} and "user_redbark"."user" = ${user} order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                          signal,
                      ),
                  MAX_COVERAGE_SOURCES,
              )
            : [],
        providers.has("stripe")
            ? collectRows(
                  (from, to) =>
                      queryResult<StripeCoverageSource>(
                          db,
                          sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."livemode", t."disabled_at", t."last_success_at", t."last_error_code", t."sync_cursor", t."sync_until" from stash."stripe_connection" t  where t."user" = ${user} order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                          signal,
                      ),
                  MAX_COVERAGE_SOURCES,
              )
            : [],
        providers.has("stripe")
            ? queryResult<
                  Pick<
                      Tables<"user_preferences">,
                      "is_stripe_integration_enabled"
                  >
              >(
                  db,
                  sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."is_stripe_integration_enabled" from stash."user_preferences" t  where t."user" = ${user} limit ${1} offset ${0}) q`,
                  signal,
              )
            : { data: [], error: null },
        providers.has("stripe") ? getInstanceConfig() : null,
    ]);

    return {
        bank,
        stripe,
        stripeEnabled:
            config?.is_stripe_api_enabled === true &&
            queryData(preferences)?.[0]?.is_stripe_integration_enabled === true,
    };
};

type RentalCoverage = { issue: string | null; lastSyncedAt: string | null };

/**
 * Checks that cached rent sources can support an arrears decision.
 *
 * @param rental - The tracked rental and its receipt matching identity.
 * @param receipts - Cached receipts that can identify the live receiving sources.
 * @param rules - The owner's configured income matching rules.
 * @param sources - Bank and Stripe coverage data for those sources.
 * @param now - The reference time for freshness.
 * @param timezone - The time zone used to determine the current reporting day.
 *
 * @returns A review reason or the oldest sync across all required sources.
 */
export const rentalPaymentCoverage = (
    rental: RentalInput & { id: string },
    receipts: IncomeReceipt[],
    rules: RuleRow[],
    sources: RentalCoverageSources,
    now: Date,
    timezone: string,
): RentalCoverage => {
    const completed: string[] = [];
    const today = receiptDate(now.toISOString(), timezone);

    const review = (issue: string): RentalCoverage => ({
        issue,
        lastSyncedAt: null,
    });

    /** Reports the slowest source so the freshness timestamp covers every receiving source. */
    const ready = (): RentalCoverage => ({
        issue: null,
        lastSyncedAt:
            completed.sort((a, b) => Date.parse(a) - Date.parse(b)).at(0) ??
            null,
    });

    /** Tracks a source's completion and checks the local day and elapsed sync age. */
    const fresh = (date: string | null): boolean => {
        if (!date) return false;

        completed.push(date);
        const age = now.getTime() - Date.parse(date);

        return (
            Number.isFinite(age) &&
            age >= 0 &&
            age <= MAX_SYNC_AGE_MS &&
            receiptDate(date, timezone) === today
        );
    };

    const matched = receipts.filter(
        (receipt) =>
            receipt.source.provider === rental.paymentProvider &&
            receipt.target?.type === "rental" &&
            receipt.target.id === rental.id,
    );
    const matchingRules = rules.filter(
        (rule) =>
            rule.enabled &&
            rule.provider === rental.paymentProvider &&
            rule.target_type === "rental" &&
            rule.target_id === rental.id,
    );

    if (rental.paymentProvider === "bank") {
        // Include explicit links, accounts seen in receipts and accounts selected by active rules
        const accounts = new Set<string>(
            rental.linkedAccountId ? [rental.linkedAccountId] : [],
        );
        for (const receipt of matched)
            if (receipt.source.provider === "bank")
                accounts.add(receipt.source.accountId);
        for (const rule of matchingRules) {
            if (rule.account_id) accounts.add(rule.account_id);
            else
                for (const account of sources.bank)
                    if (
                        account.is_livemode &&
                        account.deleted_at === null &&
                        (!rental.linkedAccountId ||
                            account.id === rental.linkedAccountId) &&
                        (!rule.connection_id ||
                            account.user_redbark_id === rule.connection_id)
                    )
                        accounts.add(account.id);
        }

        if (!accounts.size)
            return review(
                "Link the receiving bank account or set up an income matching rule to identify the rent source.",
            );

        if (
            [...accounts].some((id) => {
                const account = sources.bank.find((row) => row.id === id);

                return (
                    account?.is_livemode !== true ||
                    account.deleted_at !== null ||
                    !fresh(account.user_redbark.last_synced_at)
                );
            })
        )
            return review(
                "The receiving bank source has not completed a live sync today. Cached payments may be incomplete.",
            );

        return ready();
    }

    if (rental.paymentProvider === "stripe") {
        if (!sources.stripeEnabled)
            return review(
                "Stripe syncing is disabled. Cached payments may be incomplete.",
            );

        // Broad rules can match any live Stripe connection, so each must be current
        const connections = new Set(
            matched.map((receipt) => receipt.source.connectionId),
        );
        for (const rule of matchingRules) {
            const connection = rule.connection_id ?? rule.account_id;
            if (connection) connections.add(connection);
            else
                for (const source of sources.stripe)
                    if (source.livemode) connections.add(source.id);
        }

        if (!connections.size)
            return review(
                "Set up an income matching rule or assign a Stripe payment to identify the rent source.",
            );

        if (
            [...connections].some((id) => {
                const source = sources.stripe.find((row) => row.id === id);

                return (
                    !source?.livemode ||
                    source.disabled_at !== null ||
                    source.last_error_code !== null ||
                    source.sync_cursor !== null ||
                    source.sync_until !== null ||
                    !fresh(source.last_success_at)
                );
            })
        )
            return review(
                "The rent source needs a complete, successful live Stripe sync today. Cached payments may be incomplete.",
            );

        // An unattributed reversal in a matched source can still change the rental balance
        if (
            receipts.some(
                (receipt) =>
                    receipt.source.provider === "stripe" &&
                    connections.has(receipt.source.connectionId) &&
                    receipt.currency === rental.currency &&
                    receipt.date >=
                        (rental.paymentStartDate ?? rental.nextDue) &&
                    receipt.date <= (today ?? "") &&
                    (receipt.isReversal || receipt.kind === "refund") &&
                    (receipt.classification === "unassigned" ||
                        receipt.classification === "ambiguous"),
            )
        )
            return review(
                "A Stripe refund or restored payment in the rent source needs attribution before the balance can be confirmed.",
            );
    }

    return ready();
};
