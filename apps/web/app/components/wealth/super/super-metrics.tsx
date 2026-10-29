import { money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";

import { Metrics } from "../shared/metrics";

export function SuperMetrics({
    data,
}: {
    data: Pick<WealthState, "summary" | "pagination">;
}) {
    return (
        <Metrics
            items={[
                {
                    label: "Total super balance",
                    value: money(data.summary.super),
                    detail: "AUD · included in net worth",
                },
                {
                    label: "Super accounts",
                    value: String(data.pagination.superAccounts.total),
                },
                {
                    label: "Contribution records",
                    value: String(data.pagination.superContributions.total),
                },
            ]}
        />
    );
}
