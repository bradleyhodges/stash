"use client";

import {
    type CashFlowFilters,
    cashFlowFilters,
    MAX_CASH_FLOW_DAYS,
} from "@repo/database/transactions/cash-flow";
import { IconBomb } from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import { EmptyState } from "../shared/empty-state";
import { RefreshNotice } from "../shared/load-state";
import { Section, SectionContent } from "../shared/section";
import { FlowSpending } from "../transactions/insights/spending";
import { FlowTrend } from "../transactions/insights/trend";
import styles from "./cash-flow.module.css";
import { FlowCoverage } from "./coverage";
import { FlowLoadState } from "./load-state";
import { FlowTotals } from "./totals";

/**
 * Validates the active transaction filters and renders cash-flow results only when the
 * filtered data is available.
 *
 * @param props - The active transaction filters and insights heading.
 */
export const TransactionInsights = ({
    filters,
    sectionHeader,
}: {
    filters: CashFlowFilters;
    sectionHeader: ReactNode;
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
        <Section>
            {sectionHeader}

            <SectionContent>
                {flow && query.error && (
                    <RefreshNotice
                        error={query.error}
                        retry={() => void query.refetch()}
                        isFetching={query.isFetching}
                    />
                )}

                {!flow ? (
                    <FlowLoadState
                        error={query.error}
                        retry={() => void query.refetch()}
                    />
                ) : !flow.count ? (
                    <>
                        <EmptyState
                            title="No matching cash flow"
                            description={`Try a different account, description or period. Only posted ${flow.currency} activity, excluding transfers and ignored receipts, is included.`}
                        />

                        <FlowCoverage flow={flow} />
                    </>
                ) : (
                    <div
                        className={`${styles.loaded} space-y-5`}
                        key={JSON.stringify(filters)}
                    >
                        <FlowTotals flow={flow} />

                        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
                            <FlowTrend flow={flow} />

                            <FlowSpending flow={flow} />
                        </div>

                        <FlowCoverage flow={flow} />
                    </div>
                )}
            </SectionContent>
        </Section>
    );
};
