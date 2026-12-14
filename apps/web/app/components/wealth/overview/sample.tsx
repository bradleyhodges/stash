import { Separator } from "@repo/design-system/components/separator";
import type { ReactElement } from "react";
import { TRANSACTION_SAMPLE } from "../transactions/table/sample";
import { OverviewColumns } from "./columns";
import { PulseSample } from "./pulse";
import { OverviewRecentTransactionsTable } from "./recent-transactions/table";

/** Reserve the first viewport without starting dashboard queries, charts or live clocks. */
export const DashboardSample = (): ReactElement => (
    <OverviewColumns
        aside={
            <>
                <div className="rounded-xl bg-accent px-6 py-5">
                    <p className="font-bold">Financial quarter</p>

                    <QuarterSample />
                </div>

                <div className="rounded-xl bg-accent p-1">
                    <p className="px-5 py-2.5 font-bold">Worth a look</p>

                    <InsightsSample />
                </div>

                <div
                    skullet-block=""
                    className="mx-auto size-44 rounded-full"
                />
            </>
        }
    >
        <div className="space-y-6">
            <header className="space-y-1">
                <p className="text-[1.67rem] font-semibold">
                    Good morning, friend
                </p>

                <p className="text-xs">Dashboard refreshed today</p>
            </header>

            <PulseSample />
        </div>

        <Separator className="my-6" />

        <div className="space-y-5">
            <div className="space-y-1">
                <p className="text-base font-medium">Net worth</p>

                <p className="font-flex text-4xl leading-none font-semibold sm:text-5xl">
                    $123,456.78
                </p>
            </div>

            <div skullet-block="" className="h-56 rounded-lg sm:h-64" />
        </div>

        <Separator className="mt-10 mb-9" />

        <div>
            <p className="mb-4 text-lg font-bold">Latest activity</p>

            <OverviewRecentTransactionsTable
                transactions={TRANSACTION_SAMPLE}
            />
        </div>
    </OverviewColumns>
);

/** Reserve the countdown, progress indicator and date labels without assuming a calendar. */
export const QuarterSample = (): ReactElement => (
    <div className="mt-3">
        <p className="text-sm">
            <span className="text-2xl font-bold">30</span> days left until
            quarter end
        </p>

        <div skullet-block="" className="mt-2 mb-1.5 h-1.75 rounded-full" />

        <div className="flex justify-between text-[11px]">
            <span>Start date</span>

            <span>End date</span>
        </div>
    </div>
);

/** Match the collapsed insight stack without mounting its hover and motion handlers. */
export const InsightsSample = (): ReactElement => (
    <div className="min-h-28 space-y-2 rounded-xl bg-kumo-base p-4">
        <p className="text-sm font-medium">Monthly activity</p>

        <p className="text-xs">Activity for this reporting period</p>
    </div>
);
