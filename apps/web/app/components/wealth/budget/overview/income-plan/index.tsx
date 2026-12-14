import { cn } from "@repo/design-system/lib/utils";
import { money } from "@/lib/wealth/format";
import { SectionTitle } from "../../../shared/section";

export const BudgetOverviewIncomePlan = ({
    income,
    currency,
    plannedSpending,
    plannedSavings,
    unallocated,
}: {
    income: number;
    currency: string;
    plannedSpending: number;
    plannedSavings: number;
    unallocated: number;
}) => {
    const spendingPercentage = plannedSpending / income;
    const savingsPercentage = plannedSavings / income;
    const unallocatedPercentage = unallocated / income;

    return (
        <div className="flex h-62.5 flex-col justify-between overflow-hidden rounded-xl border border-kumo-line bg-white p-5">
            <div className="flex flex-col gap-0.5">
                <SectionTitle className="text-[15px]!">
                    Monthly income plan
                </SectionTitle>

                <span className="block font-flex text-2xl font-bold">
                    {money(income, currency)}
                </span>

                <span className="mt-0.5 text-xs text-kumo-subtle">
                    Expected income
                </span>
            </div>

            <div className="flex w-full flex-col gap-6">
                <div className="flex flex-row items-center gap-0.5 overflow-hidden rounded-full bg-gray-100">
                    <i
                        className="h-3 rounded-[100px_50px_50px_100px] bg-primary"
                        style={{ width: `${spendingPercentage * 100}%` }}
                    />
                    <i
                        className="h-3 rounded-[50px] bg-green-600"
                        style={{ width: `${savingsPercentage * 100}%` }}
                    />
                    <i
                        className="h-3 rounded-[50px_100px_100px_50px] bg-gray-200 bg-[repeating-linear-gradient(45deg,#e5e7eb_0px,#e5e7eb_3px,#d1d5dc_3px,#d1d5dc_6px)]"
                        style={{ width: `${unallocatedPercentage * 100}%` }}
                    />
                </div>

                <div className="flex flex-col gap-2.5">
                    <IncomePlanLegend
                        color="bg-primary"
                        label="Budgeted spending"
                        amount={plannedSpending}
                        currency={currency}
                    />
                    <IncomePlanLegend
                        color="bg-green-600"
                        label="Planned savings"
                        amount={plannedSavings}
                        currency={currency}
                    />
                    <IncomePlanLegend
                        color="bg-[repeating-linear-gradient(45deg,#e5e7eb_0px,#e5e7eb_3px,#d1d5dc_3px,#d1d5dc_6px)]"
                        label="Unallocated"
                        amount={unallocated}
                        currency={currency}
                    />
                </div>
            </div>
        </div>
    );
};

const IncomePlanLegend = ({
    color,
    label,
    amount,
    currency,
}: {
    color: string;
    label: string;
    amount: number;
    currency: string;
}) => {
    return (
        <div className="flex items-center justify-between gap-4 text-sm">
            <div className="flex items-center gap-2">
                <div className={cn("size-2.25 rounded-[3px]", color)} />
                <span className="truncate">{label}</span>
            </div>

            <span
                className={cn(
                    "truncate font-flex font-medium",
                    label === "Unallocated" ? "text-green-600" : "",
                )}
            >
                {money(amount, currency)}
            </span>
        </div>
    );
};
