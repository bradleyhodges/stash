import type { NotificationEmailProps } from "@repo/email/notification";
import { z } from "zod/v4";
import { aud, digestSchema, type WealthMetric, wealthChange } from "./digest";
import type { ApplicationSettings } from "./schemas";

const WEALTH_METRICS = [
    { name: "Net worth", metric: "value" },
    { name: "Assets", metric: "assets" },
    { name: "Liabilities", metric: "liabilities" },
    { name: "Superannuation", metric: "super" },
] satisfies { name: string; metric: WealthMetric }[];

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
});

export const payloadSchema = z.object({
    title: z.string().max(160),
    body: z.string().max(500),
    path: z.enum([
        "/settings/notifications",
        "/settings/application#pro",
        "/transactions",
        "/bills",
        "/budget",
        "/dashboard",
        "/income?section=rental",
    ]),
    digest: digestSchema.optional(),
});

export type Payload = z.infer<typeof payloadSchema>;

/**
 * Turns a queue payload into email template props for this Stash instance.
 *
 * @param app - The instance title and application URL.
 * @param payload - The notification copy, destination and optional digest.
 *
 * @returns The message with resolved links and any formatted digest figures.
 */
export const emailProps = (
    app: ApplicationSettings,
    payload: Payload,
): NotificationEmailProps => {
    const base = {
        application: app.title,
        title: payload.title,
        body: payload.body,
        url: new URL(payload.path, app.applicationUrl).href,
        preferencesUrl: new URL("/settings/notifications", app.applicationUrl)
            .href,
    };

    const digest = payload.digest;
    if (!digest) return base;

    // A partial snapshot can supply a balance, while monthly change requires both endpoints
    const change = wealthChange(digest);
    const month = MONTH_FORMATTER.format(new Date(`${digest.month}T12:00:00Z`));
    const snapshot = digest.closing;

    // Describe data gaps alongside the figures they can affect
    const warnings = [
        "Based on cached, posted bank expenses. Transfers, pending payments and refunds are excluded; Stripe receipts are not added to bank spending.",
        "Reporting dates use Australia/Perth. This is a spending view, not total cash flow.",
        !digest.accountCount ? "No bank accounts are connected." : null,
        digest.excludedCurrencies.length
            ? `Other currencies excluded from spending: ${digest.excludedCurrencies.join(", ")}.`
            : null,
        digest.unknownAmounts
            ? `${digest.unknownAmounts} amounts could not be read.`
            : null,
        snapshot?.excludedCurrencies.length
            ? `Other currencies excluded from wealth: ${snapshot.excludedCurrencies.join(", ")}.`
            : null,
        "Missing or delayed bank data can change these totals.",
    ]
        .filter(Boolean)
        .join(" ");

    return {
        ...base,
        digest: {
            month,
            wealth: snapshot ? aud(snapshot.value) : "Not available",
            wealthCaption: snapshot
                ? `${snapshot.incomplete ? "Partial snapshot" : "Snapshot"} at ${snapshot.date}. Assets exclude superannuation; net worth includes it and subtracts liabilities.`
                : "Your wealth history builds automatically from daily snapshots. No snapshot is available for this month yet.",
            change:
                change === null
                    ? "Monthly change will appear once automatic history includes complete snapshots at both month ends."
                    : formatChange(change),
            wealthSummary: WEALTH_METRICS.map(({ name, metric }) => {
                const value = snapshot?.[metric];
                const delta = wealthChange(digest, metric);

                return {
                    name,
                    amount: value === undefined ? "Not available" : aud(value),
                    change: delta === null ? null : formatChange(delta),
                };
            }),
            spend: aud(digest.spend),
            spendCaption: `${digest.count} posted expenses. Previous month in the cache: ${aud(digest.previousSpend)}.`,
            categories: digest.categories.map(({ name, amount }) => ({
                name,
                amount: aud(amount),
                share: digest.spend ? (100 * amount) / digest.spend : 0,
            })),
            merchants: digest.merchants.map(({ name, amount }) => ({
                name,
                amount: aud(amount),
            })),
            purchases: digest.purchases.map(({ name, amount, date }) => ({
                name,
                amount: aud(amount),
                date,
            })),
            coverage: warnings,
        },
    };
};

const formatChange = (change: number): string =>
    `${change >= 0 ? "+" : "−"}${aud(Math.abs(change))} over the month`;
