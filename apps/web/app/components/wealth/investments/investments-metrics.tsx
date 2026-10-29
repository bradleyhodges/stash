import { money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";

import { Metrics } from "../shared/metrics";

export function InvestmentMetrics({
    data,
}: {
    data: Pick<WealthState, "holdings" | "pagination">;
}) {
    return (
        <Metrics
            items={[
                {
                    label: "Portfolio value on this page",
                    value: money(
                        data.holdings
                            .filter((item) => item.currency === "AUD")
                            .reduce(
                                (sum, item) =>
                                    sum + item.units * item.currentPrice,
                                0,
                            ),
                    ),
                    detail: "AUD · using recorded prices",
                },
                {
                    label: "Holdings",
                    value: String(data.pagination.holdings.total),
                },
                {
                    label: "Trade records",
                    value: String(data.pagination.trades.total),
                },
                {
                    label: "Distribution records",
                    value: String(data.pagination.dividends.total),
                },
            ]}
        />
    );
}
