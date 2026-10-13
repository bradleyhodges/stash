import { Progress } from "@repo/design-system/components/progress";
import { money, percent } from "@/lib/wealth/format";
import { ANNUAL_PERIODS } from "@/lib/wealth/presentation";
import type { WealthState } from "@/lib/wealth/types";
import {
    Metrics,
    MetricsItem,
    MetricsItemTitle,
    MetricsItemValue,
} from "../shared/metrics";
import {
    AllLoansBreakdownHistoryChart,
    AllLoansPaydownEstimationChart,
} from "./liabilities-metrics-charts";

export function LiabilityMetrics({
    data,
}: {
    data: Pick<WealthState, "summary" | "liabilities" | "pagination">;
}) {
    const totalPaid = data.liabilities.reduce(
        (sum, loan) => sum + (loan.startBalance - loan.currentBalance),
        0,
    );

    const progress = 10.7;

    return (
        <Metrics className="grid grid-cols-1 items-stretch lg:grid lg:grid-cols-3">
            <div className="flex w-full flex-col">
                <div className="flex flex-col border-kumo-line border-b xl:flex-row">
                    <MetricsItem className="gap-3 border-b lg:px-6 lg:py-4 xl:w-1/2 xl:border-r xl:border-b-0">
                        <MetricsItemTitle
                            label="Combined balances left"
                            help="The total amount of money still owed on all loans, including projected interest."
                        />
                        <MetricsItemValue
                            value={money(data.summary.liabilities, true)}
                            className="m-0 font-semibold"
                        />
                    </MetricsItem>

                    <MetricsItem className="gap-3 border-l-0! lg:px-6 lg:py-4 xl:w-1/2">
                        <MetricsItemTitle
                            label="Total payments made"
                            help="The total amount of money you've already paid towards all of your configured loans."
                        />
                        <MetricsItemValue
                            value={money(totalPaid, true)}
                            className="m-0 font-medium"
                        />
                    </MetricsItem>
                </div>

                <MetricsItem className="gap-3 border-0! lg:px-6 lg:py-4">
                    <MetricsItemTitle
                        label="Loan payment progress"
                        className="mb-2 min-h-0!"
                    />

                    <div className="flex flex-row flex-nowrap items-center gap-2">
                        <Progress value={progress} className="h-3 w-full" />
                        <span className="w-fit shrink-0 font-semibold text-sm">
                            {percent(progress, 1)}
                        </span>
                    </div>
                </MetricsItem>
            </div>

            <AllLoansPaydownEstimationChart data={data} />
            <AllLoansBreakdownHistoryChart data={data} />
        </Metrics>
    );
}
