"use client";

import type { CashFlow } from "@repo/database/transactions/cash-flow";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import { IconInfoCircle } from "@tabler/icons-react";
import { type JSX, type ReactNode, useId, useMemo } from "react";
import { money } from "@/lib/wealth/format";
import { SectionTitle } from "../../../shared/section";
import { spendingByCategory } from "./categories";
import { SpendingRow } from "./row";

export type SpendingProps = {
    plan: AllocationPlan;
    report?: CashFlow;
    range: { from: string; to: string };
    categoryIcons: Record<string, { icon: ReactNode }>;
};

/** Shows the monthly category budget beside posted expenses in the selected period. */
export const BudgetCategorySpending = ({
    plan,
    report,
    range,
    categoryIcons,
}: SpendingProps): JSX.Element => {
    const headingId = useId();

    // Resolve the filter against the latest report so removed categories cannot hide the table
    const rows = useMemo(
        () =>
            spendingByCategory(plan, report)
                // Sort the rows alphabetically by budgeted amount
                .sort((a, b) => (b.budget ?? 0) - (a.budget ?? 0)),
        [plan, report],
    );
    const overBudget = rows.filter((row) => (row.remaining ?? 0) < 0);
    const [firstOverBudget] = overBudget;

    return (
        <section
            aria-labelledby={headingId}
            className="@container/spending mt-4 min-w-0"
        >
            <header className="mb-3 flex items-center justify-between gap-3">
                <SectionTitle id={headingId} className="text-lg">
                    Spending by category
                </SectionTitle>
                {firstOverBudget && (
                    <p
                        className="-my-1 flex items-start gap-1.5 rounded-full border border-amber-400/30 bg-amber-50 px-2.5 py-1 text-xs leading-5 font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                        role="status"
                    >
                        <IconInfoCircle
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0"
                        />

                        {overBudget.length > 1
                            ? `${overBudget.length} categories are over budget`
                            : `${firstOverBudget.name} is ${money(Math.abs(firstOverBudget.remaining ?? 0), plan.currency)} over budget`}
                    </p>
                )}{" "}
            </header>

            {rows.length ? (
                <div
                    data-slot="table"
                    className="50 m-0! w-full rounded-xl [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
                    style={
                        {
                            "--cols-wide":
                                "minmax(220px,1.4fr) minmax(120px,180px) minmax(100px,150px) minmax(120px,180px) minmax(100px,140px) 16px",
                            "--row-h": "calc(3rem-4px)",
                            "--cols-narrow": "minmax(0,1fr) auto",
                        } as React.CSSProperties
                    }
                    role="table"
                >
                    <div
                        className="m-px grid w-full grid-cols-(--cols) items-center gap-2 rounded-xl border border-kumo-line bg-kumo-tint px-4 py-2.5 text-base font-semibold text-kumo-subtle xl:gap-6"
                        role="row"
                        tabIndex={-1}
                    >
                        <span role="cell">Category</span>
                        <span role="cell" className="text-right">
                            Budget
                        </span>
                        <span
                            role="cell"
                            className="hidden text-right xl:block"
                        >
                            Spent
                        </span>
                        <span role="cell">Used</span>
                        <span
                            role="cell"
                            className="hidden text-right xl:block"
                        >
                            Remaining
                        </span>
                        <span role="cell" className="sr-only pr-5 text-right">
                            Actions
                        </span>
                    </div>

                    <div className="w-full rounded-xl">
                        {rows.map((row) => (
                            <SpendingRow
                                key={row.name}
                                row={row}
                                currency={plan.currency}
                                range={range}
                                icon={
                                    Object.hasOwn(categoryIcons, row.name)
                                        ? categoryIcons[row.name]?.icon
                                        : null
                                }
                            />
                        ))}
                    </div>
                </div>
            ) : (
                <p className="rounded-lg border border-kumo-line px-4 py-5 text-sm text-kumo-subtle">
                    {report
                        ? "Planned expenses and recorded spending will appear here."
                        : "No planned category budgets to show yet."}
                </p>
            )}
        </section>
    );
};
