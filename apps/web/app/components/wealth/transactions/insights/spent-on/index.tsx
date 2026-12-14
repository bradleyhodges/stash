import {
    type CashFlow,
    leadingCategories,
} from "@repo/database/transactions/cash-flow";
import { type JSX, useMemo } from "react";
import { spendingColours } from "@/lib/transactions/insight-colours";
import { money } from "@/lib/wealth/format";
import { SpendingRing } from "./charts";
import { SpentOnViewAll } from "./view-all";

export type SpendingRow = {
    id: string;
    name: string;
    amount: number;
    colour: string;
};

/** Keep the chart and legend in sync when smaller categories are grouped together. */
export const FlowSpending = ({
    flow,
    measuring = false,
}: {
    flow: CashFlow;
    measuring?: boolean;
}): JSX.Element => {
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
        <div className="@container min-w-0 py-3">
            <h3 className="text-[15px]! font-bold">What you spent on</h3>

            {flow.outflow > 0 ? (
                <div className="mt-5 flex flex-col items-center gap-5 @sm:flex-row @sm:gap-3 @md:gap-5">
                    {measuring ? (
                        <div
                            skullet-block=""
                            className="size-44 shrink-0 rounded-full"
                        />
                    ) : (
                        <SpendingRing
                            currency={flow.currency}
                            rows={rows}
                            total={flow.outflow}
                        />
                    )}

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

                                <span className="shrink-0 font-flex font-medium">
                                    {money(row.amount, flow.currency)}
                                </span>

                                <span className="w-8 shrink-0 text-right tracking-tight text-kumo-subtle">
                                    {(row.amount / flow.outflow) * 100 < 1
                                        ? "<1"
                                        : Math.round(
                                              (row.amount / flow.outflow) * 100,
                                          )}
                                    %
                                </span>
                            </li>
                        ))}
                    </ol>
                </div>
            ) : (
                <p className="py-16 text-center text-sm text-kumo-subtle">
                    No spending in this selection.
                </p>
            )}

            {!measuring && flow.categories.length > rows.length && (
                <SpentOnViewAll
                    categories={flow.categories}
                    currency={flow.currency}
                />
            )}
        </div>
    );
};
