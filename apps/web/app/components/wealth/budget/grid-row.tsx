"use client";

import { useSortable } from "@dnd-kit/react/sortable";
import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/database/budget/allocation-types";
import {
    BUDGET_PRIORITIES,
    type BudgetColumn,
} from "@repo/database/budget/editor-types";
import {
    ANNUAL_PAYMENTS,
    PLAN_FREQUENCIES,
} from "@repo/database/budget/schedule";
import { Input } from "@repo/design-system/components/input";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconCheck, IconGripVertical } from "@tabler/icons-react";
import { useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { budgetGroupId } from "@/lib/wealth/budget-categories";
import { budgetExpenseShare } from "@/lib/wealth/budget-view";
import { money, percent } from "@/lib/wealth/format";
import { BankLogo } from "../shared/bank-logo";
import { BudgetItemDialog } from "./item-dialog";
import { useBudgetEditor } from "./plan-provider";
import { BudgetSelectionCheckbox } from "./selection-checkbox";

export const periodFactor = { monthly: 12, weekly: 52, yearly: 1 };

function AmountInput({
    entry,
    period,
    showCents,
}: {
    entry: RoutedEntry;
    period: "amount" | keyof typeof periodFactor;
    showCents: boolean;
}) {
    const editor = useBudgetEditor();
    const factor =
        period === "amount"
            ? ANNUAL_PAYMENTS[entry.frequency]
            : periodFactor[period];
    const value =
        period === "amount"
            ? (entry.amount ?? 0)
            : ((entry.amount ?? 0) * ANNUAL_PAYMENTS[entry.frequency]) / factor;
    const [text, setText] = useState<string | null>(null);
    const key = `${entry.id}:${period}`;
    const setInvalid = editor.setInvalidAmount;
    useEffect(() => () => setInvalid(key, false), [key, setInvalid]);
    return (
        <Input
            required
            type="number"
            inputMode="decimal"
            min="0"
            max={
                Math.floor(
                    ((1_000_000_000 * ANNUAL_PAYMENTS[entry.frequency]) /
                        factor) *
                        100,
                ) / 100
            }
            step="0.01"
            aria-label={`${entry.name} ${period === "amount" ? "payment" : period} amount in ${entry.currency}`}
            className="h-10 w-28 min-w-20 text-right text-sm tabular-nums invalid:border-red-600"
            value={text ?? value.toFixed(showCents ? 2 : 0)}
            onFocus={() => setText(value.toFixed(2))}
            onBlur={(event) => {
                if (event.currentTarget.validity.valid) setText(null);
            }}
            onChange={(event) => {
                setText(event.target.value);
                setInvalid(key, !event.currentTarget.validity.valid);
                const amount = Number(event.target.value);
                const current = editor.draft?.items.find(
                    (item) => item.sourceKey === entry.id,
                );
                if (
                    !current?.budget ||
                    !event.currentTarget.validity.valid ||
                    !Number.isFinite(amount)
                )
                    return;
                const perPayment =
                    Math.round(
                        ((amount * factor) / ANNUAL_PAYMENTS[entry.frequency] +
                            Number.EPSILON) *
                            100,
                    ) / 100;
                editor.updateItem({
                    ...current,
                    budget: { ...current.budget, amount: perPayment },
                });
            }}
        />
    );
}

export function BudgetGridRow({
    entry,
    index,
    columns,
    plan,
}: {
    entry: RoutedEntry;
    index: number;
    columns: BudgetColumn[];
    plan: AllocationPlan;
}) {
    const editor = useBudgetEditor();
    const reduced = useReducedMotion();
    const { ref, handleRef, isDragging } = useSortable({
        id: entry.id,
        index,
        group: budgetGroupId(entry),
        type:
            entry.direction === "income" ? "budget-income-item" : "budget-item",
        accept:
            entry.direction === "income" ? "budget-income-item" : "budget-item",
        disabled: !editor.editing || editor.saving,
        transition: reduced ? null : { duration: 180 },
        data: { label: entry.name },
    });
    const account = plan.accounts.find(
        (account) => account.id === entry.accountId,
    );
    const status = entry.matching?.status ?? "needs_matching";
    const expenseShare = budgetExpenseShare(entry, plan);
    return (
        <tr
            ref={ref}
            id={`budget-${entry.sourceId}`}
            data-budget-item={entry.id}
            className={cn(
                "border-kumo-line/60 border-b bg-background text-sm hover:bg-kumo-tint/20",
                isDragging && "relative z-10 shadow-md",
                editor.selectedKeys.has(entry.id) &&
                    "bg-blue-50/60 dark:bg-blue-950/30",
            )}
        >
            {editor.editing && (
                <td className="w-12 min-w-12 px-3 py-1.5">
                    <BudgetSelectionCheckbox
                        keys={[entry.id]}
                        label={`Select ${entry.name}`}
                    />
                </td>
            )}
            <td className="min-w-56 px-3 py-1.5">
                <div className="flex items-center gap-1">
                    {/* A mounted handle keeps dnd-kit accessibility attributes off the table row. */}
                    <Button
                        ref={handleRef}
                        variant="ghost"
                        shape="square"
                        hidden={!editor.editing}
                        disabled={!editor.editing || editor.saving}
                        aria-label={`Move ${entry.name}`}
                        className={cn(
                            "min-h-10 min-w-10 cursor-grab touch-none text-kumo-subtle active:cursor-grabbing",
                            !editor.editing && "hidden",
                        )}
                        icon={<IconGripVertical className="size-4" />}
                    />
                    <div className="min-w-0 py-1.5">
                        <span
                            className="block max-w-64 truncate font-medium"
                            title={entry.name}
                        >
                            {entry.name}
                        </span>
                        {(entry.issue ||
                            !entry.active ||
                            entry.currency !== "AUD" ||
                            entry.direction === "income") && (
                            <span className="block text-kumo-subtle text-xs">
                                {entry.issue ??
                                    (!entry.active
                                        ? "Upcoming"
                                        : entry.currency !== "AUD"
                                          ? entry.currency
                                          : "Income")}
                            </span>
                        )}
                    </div>
                </div>
            </td>
            {columns.map((column) => (
                <td
                    key={column}
                    className={cn(
                        "px-3 py-1.5",
                        (column in periodFactor ||
                            column === "amount" ||
                            column === "percent") &&
                            "text-right tabular-nums",
                    )}
                >
                    {column === "merchant" && (
                        <span
                            className="block max-w-40 truncate text-kumo-subtle"
                            title={entry.merchant}
                        >
                            {entry.merchant || "Not set"}
                        </span>
                    )}
                    {column === "cadence" && (
                        <span className="whitespace-nowrap text-kumo-subtle">
                            {PLAN_FREQUENCIES[entry.frequency]}
                        </span>
                    )}
                    {column === "percent" && (
                        <span
                            className="whitespace-nowrap"
                            title="Share of total monthly budget spending"
                        >
                            {expenseShare === null
                                ? "–"
                                : percent(expenseShare)}
                        </span>
                    )}
                    {(column === "amount" ||
                        column === "monthly" ||
                        column === "weekly" ||
                        column === "yearly") &&
                        (editor.editing && entry.budget ? (
                            <AmountInput
                                entry={entry}
                                period={column}
                                showCents={plan.editor?.showCents ?? true}
                            />
                        ) : (
                            <span
                                className={cn(
                                    "whitespace-nowrap",
                                    entry.direction === "income" &&
                                        "text-emerald-700 dark:text-emerald-400",
                                )}
                            >
                                {entry.amount === null
                                    ? "Not set"
                                    : money(
                                          column === "amount"
                                              ? entry.amount
                                              : (entry.amount *
                                                    ANNUAL_PAYMENTS[
                                                        entry.frequency
                                                    ]) /
                                                    periodFactor[column],
                                          entry.currency,
                                          !(plan.editor?.showCents ?? true),
                                      )}
                            </span>
                        ))}
                    {column === "account" &&
                        (account ? (
                            <span className="flex min-w-36 max-w-56 items-center gap-2">
                                <BankLogo
                                    src={account.institutionLogo}
                                    containerClassName="size-5 rounded"
                                    className="size-4"
                                />
                                <span className="truncate" title={account.name}>
                                    {account.name}
                                </span>
                            </span>
                        ) : (
                            <span className="whitespace-nowrap text-kumo-subtle">
                                Not assigned
                            </span>
                        ))}
                    {column === "priority" && (
                        <span
                            className={cn(
                                "whitespace-nowrap font-medium text-xs",
                                entry.priority === "essential"
                                    ? "text-red-700 dark:text-red-400"
                                    : entry.priority === "important"
                                      ? "text-amber-800 dark:text-amber-300"
                                      : "text-kumo-subtle",
                            )}
                        >
                            {BUDGET_PRIORITIES[entry.priority ?? "flexible"]}
                        </span>
                    )}
                    {column === "status" &&
                        (entry.direction === "income" ? (
                            <span className="text-kumo-subtle">Income</span>
                        ) : (
                            <span
                                className={cn(
                                    "inline-flex items-center gap-1 whitespace-nowrap text-xs",
                                    status === "paid"
                                        ? "text-emerald-700 dark:text-emerald-400"
                                        : "text-kumo-subtle",
                                )}
                                title={
                                    entry.matching?.lastPaidDate
                                        ? `Last paid ${entry.matching.lastPaidDate}`
                                        : undefined
                                }
                            >
                                {status === "paid" && (
                                    <IconCheck
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                )}
                                {status === "needs_matching"
                                    ? "Needs matching"
                                    : status === "paid"
                                      ? "Paid this month"
                                      : "Not paid this month"}
                            </span>
                        ))}
                </td>
            ))}
            <td className="w-12 px-1 py-1">
                <BudgetItemDialog entry={entry} />
            </td>
        </tr>
    );
}
