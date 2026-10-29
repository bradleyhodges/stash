import { money } from "@/lib/wealth/format";
import type { WealthSummary } from "@/lib/wealth/types";

import { Metrics } from "../shared/metrics";
import { Notice } from "../shared/notice";

export function OverviewSummary({ summary }: { summary: WealthSummary }) {
    return (
        <>
            <Metrics
                items={[
                    {
                        label: summary.incomplete
                            ? "Known net worth"
                            : "Net worth",
                        value: money(summary.netWorth),
                        detail: "AUD · includes superannuation",
                        help: "Net worth is the latest saved value of your assets plus superannuation, less liabilities. Linked debts are counted once. Foreign currencies are excluded until currency conversion is available.",
                    },
                    {
                        label: "Assets",
                        value: money(summary.assets),
                        detail: "Cash, investments and other assets",
                        help: "Includes positive bank balances and the latest recorded values of properties, vehicles, holdings and other assets. Superannuation is shown separately.",
                    },
                    {
                        label: "Liabilities",
                        value: money(summary.liabilities),
                        detail: "Linked debts counted once",
                        help: "Includes bank debt and manually tracked loans. Linking an asset to a loan keeps that debt from being counted again as part of the asset.",
                    },
                    {
                        label: "Superannuation",
                        value: money(summary.super),
                        detail: "Shown separately from accessible assets",
                        help: "Super is included in net worth but is separated from accessible assets used for near-term spending and early-retirement planning.",
                    },
                ]}
            />
            {(summary.incomplete || summary.excludedCurrencies.length > 0) && (
                <Notice>
                    {summary.missingBalances > 0 &&
                        `${summary.missingBalances} account balances are unavailable. `}
                    {summary.excludedCurrencies.length > 0 &&
                        `Balances in ${summary.excludedCurrencies.join(", ")} are excluded from AUD totals. `}
                    Some values may be missing, out of date, or in another
                    currency. Review account balances and valuation dates before
                    relying on these totals.
                </Notice>
            )}
        </>
    );
}
