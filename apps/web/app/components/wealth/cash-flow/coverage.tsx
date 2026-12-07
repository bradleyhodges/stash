import type { CashFlow } from "@repo/database/transactions/cash-flow";
import type { JSX } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import { TextLink } from "../shared/text-link";

export const FlowCoverage = ({ flow }: { flow: CashFlow }): JSX.Element => {
    const coverage = flow.coverage;
    const other = flow.sources.find(
        (source) => source.name === "Other credits",
    );

    return (
        <div className="space-y-2 border-t border-kumo-line pt-4 text-sm leading-5 text-kumo-subtle">
            <p>
                {flow.count.toLocaleString()} included transactions ·{" "}
                {dateLabel(flow.from)}–{dateLabel(flow.to)} · {flow.currency} ·
                Perth dates.{" "}
                {coverage.latestObservation
                    ? `Latest included-period bank observation ${dateLabel(coverage.latestObservation)}.`
                    : "No bank observations in this period."}{" "}
                Charts reflect saved records; gaps in bank-feed coverage may not
                be apparent.
            </p>

            {(coverage.transfers > 0 ||
                coverage.ignored > 0 ||
                coverage.unavailable > 0 ||
                coverage.excludedCurrencyCount > 0) && (
                <p>
                    Excluded:{" "}
                    {[
                        coverage.transfers
                            ? `${coverage.transfers} transfers`
                            : "",
                        coverage.ignored
                            ? `${coverage.ignored} ignored receipts`
                            : "",
                        coverage.unavailable
                            ? `${coverage.unavailable} unavailable amounts`
                            : "",
                        coverage.excludedCurrencyCount
                            ? `${coverage.excludedCurrencyCount} transactions in ${coverage.excludedCurrencies.join(", ")}`
                            : "",
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                    .
                </p>
            )}

            {other && (
                <p>
                    {other.count} other credits (
                    {money(other.amount, flow.currency)}) are not attributed to
                    employment or rent.{" "}
                    <TextLink href="/income">Review income matching</TextLink>
                </p>
            )}
        </div>
    );
};
