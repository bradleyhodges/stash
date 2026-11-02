"use client";

import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";

import { EmptyState } from "../shared/empty-state";
import { TextLink } from "../shared/text-link";
import styles from "./cash-flow.module.css";
import { MoneySankey } from "./charts";
import { FlowCoverage } from "./coverage";
import { FlowDetails } from "./details";
import { FlowLoadState } from "./load-state";
import { useOverviewFlow } from "./overview-provider";
import { FlowTotals } from "./totals";

export function OverviewFlowContent() {
    const { query, period, dates } = useOverviewFlow();
    const flow = query.data;
    if (!flow)
        return (
            <FlowLoadState
                error={query.error}
                retry={() => void query.refetch()}
            />
        );

    return (
        <>
            {query.error && (
                <FlowLoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            )}
            {flow.count === 0 ? (
                <>
                    <EmptyState
                        title="No cash flow to show for this period"
                        description={`Choose another period or review your bank-feed records. Transfers and transactions in currencies other than ${flow.currency} do not appear in this chart.`}
                    />
                    <FlowCoverage flow={flow} />
                </>
            ) : (
                <div key={period} className={`${styles.loaded} space-y-5`}>
                    <FlowTotals flow={flow} />
                    <MoneySankey flow={flow} />
                    <div className="md:hidden">
                        <FlowDetails flow={flow} />
                    </div>
                    <Collapsible className="hidden rounded-lg bg-kumo-tint/40 p-3 text-sm md:block">
                        <CollapsibleTrigger className="min-h-10 w-full cursor-pointer rounded text-left font-medium focus-visible:outline-2 focus-visible:outline-primary">
                            View exact amounts
                        </CollapsibleTrigger>
                        <CollapsibleContent keepMounted>
                            <div className="pt-4">
                                <FlowDetails flow={flow} />
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                    {flow.net < 0 && (
                        <p className="text-sm text-kumo-subtle">
                            The shortfall balances this diagram. It does not
                            identify whether the difference came from existing
                            cash, borrowing or another source.
                        </p>
                    )}
                    <div className="flex justify-end">
                        <TextLink
                            href={`/transactions?from=${dates.from}&to=${dates.to}`}
                        >
                            Explore these transactions
                        </TextLink>
                    </div>
                    <FlowCoverage flow={flow} />
                </div>
            )}
        </>
    );
}
