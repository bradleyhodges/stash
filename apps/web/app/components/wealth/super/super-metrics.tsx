import { money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";

import { Metrics } from "../shared/metrics";

/** Label the already-filtered super total with the report's actual currency. */
export const SuperMetrics = ({
    data,
}: {
    data: Pick<WealthState, "summary" | "pagination" | "reportingCurrency">;
}) => {
    return (
        <Metrics
            items={[
                {
                    label: "Total super balance",
                    value: money(data.summary.super, data.reportingCurrency),
                    detail: `${data.reportingCurrency} · included in net worth`,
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
};
