"use client";

import {
    type CashFlowFilters,
    cashFlowFilters,
} from "@repo/database/transactions/cash-flow";
import type { ReactNode } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent } from "../shared/section";
import styles from "./cash-flow.module.css";
import { FlowCoverage } from "./coverage";
import { FlowLoadState } from "./load-state";
import { FlowSpending } from "./spending";
import { FlowTotals } from "./totals";
import { FlowTrend } from "./trend";

export function TransactionInsights({
    filters,
    sectionHeader,
}: {
    filters: CashFlowFilters;
    sectionHeader: ReactNode;
}) {
    const query = useCashFlow(filters);
    const flow = query.data;
    if (!cashFlowFilters.safeParse(filters).success)
        return (
            <p className="rounded-xl border border-kumo-line px-4 py-3 text-kumo-subtle text-sm">
                For cash-flow charts, apply a start and end date spanning up to
                366 days. The transaction list can still show a wider period.
            </p>
        );
    return (
        <Section>
            {sectionHeader}
            <SectionContent>
                {flow && query.error && (
                    <FlowLoadState
                        error={query.error}
                        retry={() => void query.refetch()}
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
                            description="Try a different account, description or period. Only posted AUD activity, excluding transfers and ignored receipts, is included."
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
}
