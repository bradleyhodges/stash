import type { JSX } from "react";
import type { WealthSummary } from "@/lib/wealth/types";
import { Notice } from "../shared/notice";

/**
 * Warns when the totals are incomplete or leave out another currency.
 *
 * Unknown balances are never treated as zero, so the reader is told plainly
 * when a total is a known minimum rather than a complete figure.
 *
 * @param props.summary - The wealth summary for the reporting currency.
 * @param props.currency - The reporting currency.
 */
export const OverviewNotice = ({
    summary,
    currency,
}: {
    summary: WealthSummary;
    currency: string;
}): JSX.Element | null => {
    if (!summary.incomplete && summary.excludedCurrencies.length === 0)
        return null;

    return (
        <Notice>
            {summary.missingBalances > 0 &&
                `${summary.missingBalances} account ${summary.missingBalances === 1 ? "balance is" : "balances are"} unavailable. `}
            {summary.excludedCurrencies.length > 0 &&
                `Balances in ${summary.excludedCurrencies.join(", ")} are excluded from ${currency} totals. `}
            Some values may be missing, out of date or in another currency.
            Review account balances and valuation dates before relying on these
            totals.
        </Notice>
    );
};
