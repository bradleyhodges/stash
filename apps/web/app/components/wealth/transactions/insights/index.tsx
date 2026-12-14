"use client";

import {
    type CashFlowFilters,
    cashFlowFilters,
    MAX_CASH_FLOW_DAYS,
} from "@repo/database/transactions/cash-flow";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { IconBomb, IconChevronDown } from "@tabler/icons-react";
import type { JSX } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import { EmptyState } from "../../shared/empty-state";
import { LoadState, RefreshNotice } from "../../shared/load-state";
import { FlowCoverage } from "./coverage";
import { FlowTrend } from "./spent-on/trend";
import { FlowSummary } from "./summary";

/**
 * Validates the active transaction filters and renders cash-flow results only when the
 * filtered data is available.
 *
 * @param props - The active transaction filters.
 */
export const TransactionInsights = ({
    filters,
}: {
    filters: CashFlowFilters;
}): JSX.Element => {
    const query = useCashFlow(filters);
    const flow = query.data;

    if (!cashFlowFilters.safeParse(filters).success)
        return (
            <div className="flex items-center justify-center rounded-xl border border-kumo-line/60 bg-accent/30 px-8 py-12 text-sm text-kumo-subtle">
                <div className="flex flex-col items-center justify-center gap-1.5">
                    <IconBomb stroke={2} className="size-7 opacity-50" />

                    <p className="text-[14px] font-semibold">
                        Whoa there, cowboy! That's a lot of data
                    </p>

                    <p className="max-w-sm text-center text-sm text-pretty opacity-80">
                        Charts are available for selections of up to{" "}
                        {MAX_CASH_FLOW_DAYS} days. Narrow your search to view
                        the charts.
                    </p>
                </div>
            </div>
        );

    return (
        <>
            {flow && query.error && (
                <RefreshNotice
                    error={query.error}
                    retry={() => void query.refetch()}
                    isFetching={query.isFetching}
                />
            )}

            {!flow ? (
                <LoadState
                    label="Loading cash flow…"
                    error={query.error}
                    retry={() => void query.refetch()}
                >
                    <FlowSummary sample />
                </LoadState>
            ) : !flow.count ? (
                <>
                    <EmptyState
                        title="No matching cash flow"
                        description={`Try a different account, description or period. Only posted ${flow.currency} activity, excluding transfers and ignored receipts, is included.`}
                    />

                    <FlowCoverage flow={flow} />
                </>
            ) : (
                <div className="space-y-5" key={JSON.stringify(filters)}>
                    <FlowSummary flow={flow} />

                    <Collapsible>
                        <CollapsibleTrigger className="group flex min-h-10 cursor-pointer items-center gap-2 rounded-sm text-sm font-medium text-kumo-link hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                            Cash flow over time
                            <IconChevronDown
                                aria-hidden="true"
                                className="size-4 group-aria-expanded:rotate-180"
                            />
                        </CollapsibleTrigger>

                        <CollapsibleContent className="pt-3">
                            <FlowTrend flow={flow} />
                        </CollapsibleContent>
                    </Collapsible>

                    <FlowCoverage flow={flow} />
                </div>
            )}
        </>
    );
};
