import type { ReactElement } from "react";
import { RecordsSample } from "../../loading/records";
import { BudgetOverviewIncomePlan } from "./overview/income-plan";

/** Reserve the fixed-height spending card without loading its artwork or starting a progress timer. */
export const SpendingSample = (): ReactElement => (
    <div className="flex h-62.5 flex-col justify-between rounded-xl border border-kumo-line bg-kumo-base p-6">
        <div className="space-y-2">
            <p className="text-base font-semibold">
                Expenses remaining this month
            </p>

            <p className="font-flex text-4xl font-bold">$1,234.56</p>

            <p className="text-xs">Days left this month</p>
        </div>

        <div className="space-y-2">
            <p className="text-sm">Monthly expenses</p>

            <div skullet-block="" className="h-2 rounded-full" />
        </div>
    </div>
);

/** Follow the overview's container breakpoint, including when the sidebar is open. */
export const BudgetOverviewSample = (): ReactElement => (
    <div className="@container">
        <div className="grid items-start gap-6 2xl:pt-12 @min-[57rem]:grid-cols-[minmax(0,2.2fr)_1px_minmax(18rem,1fr)] 2xl:@min-[57rem]:gap-x-10">
            <SpendingSample />

            <div className="hidden self-stretch bg-kumo-line @min-[57rem]:row-span-2 @min-[57rem]:block" />

            <BudgetOverviewIncomePlan
                currency="AUD"
                income={5000}
                plannedSpending={3000}
                plannedSavings={1500}
                unallocated={500}
            />

            <RecordsSample />
        </div>
    </div>
);

/** Reuse the same allocation summary and records while either the plan or editor is pending. */
export const BudgetItemsSample = (): ReactElement => (
    <div className="space-y-10 pt-7">
        <div className="grid gap-px overflow-hidden rounded-xl border border-kumo-line bg-kumo-line md:grid-cols-2 xl:grid-cols-[1fr_1fr_2fr]">
            {["Monthly income", "Monthly expenses"].map((title) => (
                <div className="space-y-5 bg-kumo-base p-5" key={title}>
                    <p className="text-sm">{title}</p>

                    <p className="text-xl font-bold">$1,234.56</p>

                    <p className="text-sm">Monthly allocation</p>

                    <div skullet-block="" className="h-2 rounded-full" />
                </div>
            ))}

            <div className="flex items-center gap-5 bg-kumo-base p-5 md:col-span-2 xl:col-span-1">
                <div
                    skullet-block=""
                    className="size-28 shrink-0 rounded-full sm:size-36"
                />

                <div className="min-w-0 space-y-2 text-sm">
                    <p>Expenses</p>

                    <p>Savings</p>

                    <p>Unallocated</p>
                </div>
            </div>
        </div>

        <RecordsSample />
    </div>
);
