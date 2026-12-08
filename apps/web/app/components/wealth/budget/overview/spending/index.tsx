"use client";

import type { CashFlow } from "@repo/database/transactions/cash-flow";
import { transactionQueryParams } from "@repo/database/transactions/filters";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { cn } from "@repo/design-system/lib/utils";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import { IconChevronRight, IconInfoCircle, IconTag } from "@tabler/icons-react";
import { type JSX, type ReactNode, useId, useMemo, useState } from "react";
import { money, percent } from "@/lib/wealth/format";
import { ListSelectField } from "../../../forms/select-field";
import { SectionTitle } from "../../../shared/section";
import { TextLink } from "../../../shared/text-link";
import { type CategorySpending, spendingByCategory } from "./categories";

const ALL_CATEGORIES = "all";
const COMPACT_LABEL =
    "block text-xs text-kumo-subtle @min-[35rem]/spending:hidden";
const TABLE_CELL =
    "min-w-0 p-0 @min-[35rem]/spending:border-b @min-[35rem]/spending:border-kumo-hairline @min-[35rem]/spending:px-3 @min-[35rem]/spending:py-2.5";

type SpendingProps = {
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
    const [selection, setSelection] = useState<string | null>(ALL_CATEGORIES);

    // Resolve the filter against the latest report so removed categories cannot hide the table
    const rows = useMemo(
        () => spendingByCategory(plan, report),
        [plan, report],
    );
    const selected = rows.find((row) => `category:${row.name}` === selection);
    const visibleRows = selected ? [selected] : rows;
    const overBudget = visibleRows.filter((row) => (row.remaining ?? 0) < 0);
    const [firstOverBudget] = overBudget;

    return (
        <section
            aria-labelledby={headingId}
            className="@container/spending min-w-0"
        >
            <header className="mb-3 flex items-center justify-between gap-3">
                <SectionTitle id={headingId} className="text-lg">
                    Spending by category
                </SectionTitle>

                {rows.length > 0 && (
                    <ListSelectField
                        label="Filter spending by category"
                        showLabel={false}
                        value={selected ? selection : ALL_CATEGORIES}
                        onValueChange={setSelection}
                        items={[
                            { value: ALL_CATEGORIES, label: "All categories" },
                            ...rows.map(({ name }) => ({
                                value: `category:${name}`,
                                label: name,
                            })),
                        ]}
                        containerClassName="w-36 shrink-0 @min-[35rem]/spending:w-40"
                        triggerContainerClassName="h-8 pointer-coarse:h-11"
                        className="bg-kumo-control px-3 text-sm font-normal text-kumo-default"
                    />
                )}
            </header>

            {visibleRows.length ? (
                <Table
                    role="table"
                    aria-labelledby={headingId}
                    className="block text-sm tabular-nums @min-[35rem]/spending:table @min-[35rem]/spending:border-separate @min-[35rem]/spending:border-spacing-0"
                >
                    <TableHeader
                        role="rowgroup"
                        className="sr-only @min-[35rem]/spending:not-sr-only [&_th]:border-y [&_th]:border-kumo-line [&_th]:bg-kumo-tint [&_th]:px-4 [&_th]:py-0! [&_th]:text-base [&_th]:leading-none [&_th]:font-semibold [&_th]:text-kumo-subtle"
                    >
                        <TableRow role="row">
                            <TableHead
                                role="columnheader"
                                scope="col"
                                className="rounded-l-xl border-l"
                            >
                                Category
                            </TableHead>

                            <TableHead
                                role="columnheader"
                                scope="col"
                                className="text-right"
                            >
                                Budget
                            </TableHead>

                            <TableHead
                                role="columnheader"
                                scope="col"
                                className="text-right"
                            >
                                Spent
                            </TableHead>

                            <TableHead role="columnheader" scope="col">
                                Used
                            </TableHead>

                            <TableHead
                                role="columnheader"
                                scope="col"
                                className="rounded-r-xl border-r text-right"
                            >
                                Remaining
                            </TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody
                        role="rowgroup"
                        className="block border-t border-kumo-hairline @min-[35rem]/spending:table-row-group @min-[35rem]/spending:border-0"
                    >
                        {visibleRows.map((row) => (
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
                    </TableBody>
                </Table>
            ) : (
                <p className="rounded-lg border border-kumo-line px-4 py-5 text-sm text-kumo-subtle">
                    {report
                        ? "Planned expenses and recorded spending will appear here."
                        : "No planned category budgets to show yet."}
                </p>
            )}

            {firstOverBudget && (
                <p
                    className="mt-3 flex items-start gap-2 text-xs leading-5 text-kumo-subtle"
                    role="status"
                >
                    <IconInfoCircle
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0"
                    />

                    {overBudget.length > 1
                        ? `${overBudget.length} categories are over budget.`
                        : `${firstOverBudget.name} is ${money(Math.abs(firstOverBudget.remaining ?? 0), plan.currency)} over budget.`}
                </p>
            )}
        </section>
    );
};

/** Keeps the same values and transaction link when the table stacks on narrow screens. */
const SpendingRow = ({
    row,
    currency,
    range,
    icon,
}: {
    row: CategorySpending;
    currency: string;
    range: SpendingProps["range"];
    icon?: ReactNode;
}): JSX.Element => {
    const overspent = (row.remaining ?? 0) < 0;
    const href = `/transactions?${transactionQueryParams({
        ...range,
        categories: [row.name],
        direction: "expense",
    })}`;

    return (
        <TableRow
            role="row"
            className="relative grid grid-cols-3 gap-x-3 gap-y-2 border-kumo-hairline px-4 py-2 text-base leading-none @min-[35rem]/spending:table-row @min-[35rem]/spending:p-0 [&_td:first-child]:pl-0 @min-[35rem]/spending:[&_td:first-child]:pl-4 [&_td:last-child]:pr-0 @min-[35rem]/spending:[&_td:last-child]:pr-10"
        >
            <TableCell
                role="cell"
                className={cn(
                    TABLE_CELL,
                    "col-span-3 pr-7 whitespace-normal @min-[35rem]/spending:pr-3",
                )}
            >
                <TextLink
                    href={href}
                    prefetch={false}
                    aria-label={`View ${row.name} transactions`}
                    className="inline-flex min-w-0 items-center gap-2 truncate font-medium text-ellipsis text-kumo-default after:absolute after:inset-0 after:content-['']"
                >
                    <span
                        aria-hidden="true"
                        className="inline-flex size-4 shrink-0 items-center justify-center text-kumo-subtle [&>svg]:size-4"
                    >
                        {icon ?? <IconTag />}
                    </span>

                    <span className="wrap-anywhere">{row.name}</span>

                    <IconChevronRight
                        aria-hidden="true"
                        className="absolute top-3.5 right-4 size-4 text-kumo-subtle @min-[35rem]/spending:top-1/2 @min-[35rem]/spending:-translate-y-1/2"
                    />
                </TextLink>
            </TableCell>

            <TableCell
                role="cell"
                className={cn(TABLE_CELL, "@min-[35rem]/spending:text-right")}
            >
                <span aria-hidden="true" className={COMPACT_LABEL}>
                    Budget
                </span>

                {money(row.budget, currency)}
            </TableCell>

            <TableCell
                role="cell"
                className={cn(TABLE_CELL, "@min-[35rem]/spending:text-right")}
            >
                <span aria-hidden="true" className={COMPACT_LABEL}>
                    Spent
                </span>

                {row.spent === null ? (
                    <UnavailableAmount />
                ) : (
                    money(row.spent, currency)
                )}
            </TableCell>

            <TableCell
                role="cell"
                className={cn(TABLE_CELL, "col-span-3 row-start-3")}
            >
                <span aria-hidden="true" className={COMPACT_LABEL}>
                    Used
                </span>

                {row.used === null ? (
                    row.spent === null ? (
                        <UnavailableAmount />
                    ) : (
                        <span className="text-xs text-kumo-subtle">
                            No budget
                        </span>
                    )
                ) : (
                    <div className="flex items-center gap-2 @min-[35rem]/spending:w-28 @min-[41rem]/spending:w-36">
                        <span
                            aria-hidden="true"
                            className="h-1.5 flex-1 overflow-hidden rounded-full bg-kumo-line"
                        >
                            <span
                                className={cn(
                                    "block h-full rounded-full",
                                    overspent
                                        ? "bg-red-600 dark:bg-red-400"
                                        : "bg-primary dark:bg-blue-400",
                                )}
                                style={{ width: `${Math.min(100, row.used)}%` }}
                            />
                        </span>

                        <span className="min-w-9 text-right text-xs text-kumo-subtle">
                            {percent(row.used, 0)}
                        </span>
                    </div>
                )}
            </TableCell>

            <TableCell
                role="cell"
                className={cn(
                    TABLE_CELL,
                    "col-start-3 row-start-2 @min-[35rem]/spending:text-right",
                    overspent && "font-medium text-red-700 dark:text-red-300",
                )}
            >
                <span aria-hidden="true" className={COMPACT_LABEL}>
                    Remaining
                </span>

                {row.remaining === null ? (
                    <UnavailableAmount />
                ) : (
                    money(row.remaining, currency)
                )}
            </TableCell>
        </TableRow>
    );
};

const UnavailableAmount = (): JSX.Element => (
    <span className="text-kumo-subtle">
        <span aria-hidden="true">—</span>

        <span className="sr-only">Not available</span>
    </span>
);
