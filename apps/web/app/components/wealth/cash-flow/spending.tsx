import {
    type CashFlow,
    leadingCategories,
} from "@repo/database/transactions/cash-flow";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";

import { spendingColours } from "@/lib/transactions/insight-colours";
import { money } from "@/lib/wealth/format";

import { SpendingRing } from "./charts";
import { FlowList } from "./details";

export function FlowSpending({ flow }: { flow: CashFlow }) {
    return (
        <div className="min-w-0">
            <h3 className="text-sm font-medium">What you spent on</h3>
            <p className="mt-1 text-sm text-kumo-subtle">
                Largest categories · bank and reviewed labels
            </p>
            {flow.outflow > 0 ? (
                <>
                    <SpendingRing flow={flow} />
                    <ol className="space-y-2.5">
                        {leadingCategories(flow.categories).map(
                            (row, index) => (
                                <li
                                    key={row.name}
                                    className="flex items-center gap-2 text-sm"
                                >
                                    <i
                                        className="size-2 shrink-0 rounded-full"
                                        style={{
                                            background:
                                                spendingColours[
                                                    index %
                                                        spendingColours.length
                                                ],
                                        }}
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
                                    <span className="w-10 shrink-0 text-right text-kumo-subtle tabular-nums">
                                        {(row.amount / flow.outflow) * 100 < 1
                                            ? "<1"
                                            : Math.round(
                                                  (row.amount / flow.outflow) *
                                                      100,
                                              )}
                                        %
                                    </span>
                                </li>
                            ),
                        )}
                    </ol>
                    {flow.categories.length > 6 && (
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
}
