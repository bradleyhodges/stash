import type { NotificationEmailProps } from "@repo/email/notification";
import { z } from "zod/v4";

import { aud, digestSchema, type WealthMetric, wealthChange } from "./digest";
import type { ApplicationSettings } from "./schemas";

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
const wealthMetrics = [
    { name: "Net worth", metric: "value" },
    { name: "Assets", metric: "assets" },
    { name: "Liabilities", metric: "liabilities" },
    { name: "Superannuation", metric: "super" },
] satisfies { name: string; metric: WealthMetric }[];
const formatChange = (change: number) =>
    `${change >= 0 ? "+" : "−"}${aud(Math.abs(change))} over the month`;
const monthFormatter = new Intl.DateTimeFormat("en-AU", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
});

export function emailProps(
    app: ApplicationSettings,
    payload: Payload,
): NotificationEmailProps {
    const base = {
        application: app.title,
        title: payload.title,
        body: payload.body,
        url: new URL(payload.path, app.applicationUrl).href,
        preferencesUrl: new URL("/settings/notifications", app.applicationUrl)
            .href,
    };
    const d = payload.digest;
    if (!d) return base;
    const change = wealthChange(d);
    const month = monthFormatter.format(new Date(`${d.month}T12:00:00Z`));
    const snapshot = d.closing;
    const warnings = [
        "Based on cached, posted bank expenses. Transfers, pending payments and refunds are excluded; Stripe receipts are not added to bank spending.",
        "Reporting dates use Australia/Perth. This is a spending view, not total cash flow.",
        !d.accountCount ? "No bank accounts are connected." : null,
        d.excludedCurrencies.length
            ? `Other currencies excluded from spending: ${d.excludedCurrencies.join(", ")}.`
            : null,
        d.unknownAmounts
            ? `${d.unknownAmounts} amounts could not be read.`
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
            wealthSummary: wealthMetrics.map(({ name, metric }) => {
                const value = snapshot?.[metric];
                const delta = wealthChange(d, metric);

                return {
                    name,
                    amount: value === undefined ? "Not available" : aud(value),
                    change: delta === null ? null : formatChange(delta),
                };
            }),
            spend: aud(d.spend),
            spendCaption: `${d.count} posted expenses. Previous month in the cache: ${aud(d.previousSpend)}.`,
            categories: d.categories.map((x) => ({
                name: x.name,
                amount: aud(x.amount),
                share: d.spend ? (100 * x.amount) / d.spend : 0,
            })),
            merchants: d.merchants.map((x) => ({
                name: x.name,
                amount: aud(x.amount),
            })),
            purchases: d.purchases.map((x) => ({
                name: x.name,
                amount: aud(x.amount),
                date: x.date,
            })),
            coverage: warnings,
        },
    };
}
