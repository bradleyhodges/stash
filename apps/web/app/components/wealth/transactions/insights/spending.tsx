import {
    type CashFlow,
    leadingCategories,
} from "@repo/database/transactions/cash-flow";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { type JSX, useMemo } from "react";
import { spendingColours } from "@/lib/transactions/insight-colours";
import { money } from "@/lib/wealth/format";
import { SpendingRing } from "./charts";
import { FlowList } from "./details";

export type SpendingRow = {
    id: string;
    name: string;
    amount: number;
    colour: string;
};

/** Keep the chart and legend in sync when smaller categories are grouped together. */
export const FlowSpending = ({ flow }: { flow: CashFlow }): JSX.Element => {
    // Assign a safe identifier and colour by rank, independent of the original bank label
    const rows = useMemo<SpendingRow[]>(
        () =>
            leadingCategories(flow.categories).map(
                ({ name, amount }, index) => ({
                    id: `category-${index}`,
                    name,
                    amount,
                    colour: spendingColours[index % spendingColours.length],
                }),
            ),
        [flow.categories],
    );

    return (
        <div className="@container min-w-0">
            <h3 className="text-sm font-medium">What you spent on</h3>

            <p className="mt-1 text-sm text-kumo-subtle">
                Largest categories · bank and reviewed labels
            </p>

            {flow.outflow > 0 ? (
                <>
                    <div className="mt-5 flex flex-col items-center gap-5 @sm:flex-row @sm:gap-3 @md:gap-5">
                        <SpendingRing
                            currency={flow.currency}
                            rows={rows}
                            total={flow.outflow}
                        />

                        <ol className="w-full min-w-0 flex-1 space-y-3">
                            {rows.map((row) => (
                                <li
                                    key={row.id}
                                    className="flex items-center gap-1.5 text-sm @md:gap-2"
                                >
                                    <i
                                        className="size-2 shrink-0 rounded-full"
                                        style={{ backgroundColor: row.colour }}
                                    />

                                    <span
                                        className="min-w-0 flex-1 truncate"
                                        title={row.name}
                                    >
                                        {row.name}
                                    </span>

                                    <span className="shrink-0 font-medium tabular-nums">
                                        {money(row.amount, flow.currency)}
                                    </span>

                                    <span className="w-8 shrink-0 text-right text-kumo-subtle tabular-nums">
                                        {(row.amount / flow.outflow) * 100 < 1
                                            ? "<1"
                                            : Math.round(
                                                  (row.amount / flow.outflow) *
                                                      100,
                                              )}
                                        %
                                    </span>
                                </li>
                            ))}
                        </ol>
                    </div>

                    {flow.categories.length > rows.length && (
                        <Collapsible className="mt-4 text-sm">
                            <CollapsibleTrigger className="min-h-10 w-full cursor-pointer rounded text-left text-kumo-subtle focus-visible:outline-2 focus-visible:outline-primary">
                                View all {flow.categories.length} categories
                            </CollapsibleTrigger>

                            <CollapsibleContent keepMounted>
                                <div className="pt-4">
                                    <FlowList
                                        title="Spending by category"
                                        rows={flow.categories}
                                        currency={flow.currency}
                                    />
                                </div>
                            </CollapsibleContent>
                        </Collapsible>
                    )}
                </>
            ) : (
                <p className="py-16 text-center text-sm text-kumo-subtle">
                    No spending in this selection.
                </p>
            )}
        </div>
    );
};
