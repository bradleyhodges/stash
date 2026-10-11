import { money } from "@/lib/wealth/format";
import { ANNUAL_PERIODS } from "@/lib/wealth/presentation";
import type { WealthState } from "@/lib/wealth/types";
import { Metrics } from "../shared/metrics";

export function LiabilityMetrics({
    data,
}: {
    data: Pick<WealthState, "summary" | "liabilities" | "pagination">;
}) {
    return (
        <Metrics
            items={[
                {
                    label: "Total liabilities",
                    value: money(data.summary.liabilities),
                    detail: "AUD · includes bank debts without a linked manual loan",
                },
                {
                    label: "Tracked loans",
                    value: data.pagination.liabilities.total,
                },
                {
                    label: "Scheduled per month",
                    value: money(
                        data.liabilities
                            .filter((loan) => loan.currency === "AUD")
                            .reduce(
                                (sum, loan) =>
                                    sum +
                                    (loan.minimumPayment *
                                        ANNUAL_PERIODS[loan.frequency]) /
                                        12,
                                0,
                            ),
                    ),
                    detail: "Monthly equivalent · AUD loans shown",
                    help: "Annualises each scheduled payment to a monthly average. This is not a forecast of the payments due this month.",
                },
            ]}
        />
    );
}
