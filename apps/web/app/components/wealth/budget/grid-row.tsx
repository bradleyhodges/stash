"use client";

import { useSortable } from "@dnd-kit/react/sortable";
import { useMaskito } from "@maskito/react";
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
import { Badge } from "@repo/design-system/components/badge";
import { Input } from "@repo/design-system/components/input";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconAlertOctagon,
    IconCheck,
    IconFlag,
    IconGripVertical,
    IconSunglasses,
    IconTilde,
} from "@tabler/icons-react";
import { useReducedMotion } from "framer-motion";
import {
    type ComponentProps,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import { numberMask, numericValidity } from "@/lib/maskito";
import { budgetGroupId } from "@/lib/wealth/budget-categories";
import { budgetExpenseShare } from "@/lib/wealth/budget-view";
import { money, percent } from "@/lib/wealth/format";
import { NumberField } from "../forms/number-field";
import { BankLogo } from "../shared/bank-logo";
import { BudgetGridRowActions } from "./grid-row-actions";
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
        <NumberField
            required
            inputMode="decimal"
            min="0"
            max={
                Math.floor(
                    ((1_000_000_000 * ANNUAL_PAYMENTS[entry.frequency]) /
                        factor) *
                        100,
                ) / 100
            }
            showLabel={false}
            step="0.01"
            aria-label={`${entry.name} ${period === "amount" ? "payment" : period} amount in ${entry.currency}`}
            label={`${entry.name} ${period === "amount" ? "payment" : period} amount in ${entry.currency}`}
            className="h-9 w-28 min-w-20 text-right text-sm! tabular-nums invalid:border-red-600"
            prefix="$"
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
                "peer/row border-kumo-line/60 border-b bg-background text-sm hover:bg-kumo-tint/20",
                isDragging && "relative z-10 shadow-md",
                editor.selectedKeys.has(entry.id) &&
                    "bg-blue-50/60 dark:bg-blue-950/30",
            )}
        >
            {editor.editing && (
                <td className="w-4 min-w-4 py-1 pl-3">
                    <BudgetSelectionCheckbox
                        keys={[entry.id]}
                        label={`Select ${entry.name}`}
                    />
                </td>
            )}

            <td className="min-w-56 px-3 py-1">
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
                            "ml-6 min-h-10 min-w-10 cursor-grab touch-none text-kumo-subtle active:cursor-grabbing",
                            !editor.editing && "hidden",
                        )}
                        icon={<IconGripVertical className="size-4" />}
                    />

                    <div
                        className={cn(
                            "min-w-0 py-1",
                            !editor.editing && "pl-12.5",
                        )}
                    >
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
                                          : `${capitalizeFirstLetter(entry.source)} income`)}
                            </span>
                        )}
                    </div>
                </div>
            </td>

            {columns.map((column) => {
                const PriorityIcon =
                    entry.priority === "essential"
                        ? IconAlertOctagon
                        : entry.priority === "important"
                          ? IconFlag
                          : entry.priority === "optional"
                            ? IconSunglasses
                            : IconTilde;

                return (
                    <td
                        key={column}
                        className={cn(
                            "px-3 py-1",
                            (column in periodFactor ||
                                column === "amount" ||
                                column === "percent") &&
                                "tabular-nums",
                            column in periodFactor ||
                                (column === "amount" && "text-right"),
                            column === "percent" && "text-center",
                        )}
                    >
                        {column === "merchant" &&
                            (entry.direction === "income" ? (
                                <span className="text-center text-kumo-subtle">
                                    —
                                </span>
                            ) : entry?.merchant ? (
                                <span
                                    className="block max-w-40 truncate"
                                    title={entry.merchant}
                                >
                                    {entry.merchant}
                                </span>
                            ) : (
                                <span className="block max-w-40 truncate text-kumo-subtle/50 text-xs">
                                    Not set
                                </span>
                            ))}

                        {column === "cadence" && (
                            <Badge
                                className={cn(
                                    "whitespace-nowrap",
                                    entry.frequency === "week" &&
                                        "bg-green-100/80 text-green-800 dark:bg-green-950 dark:text-green-300",
                                    entry.frequency === "fortnight" &&
                                        "bg-blue-100/80 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
                                    entry.frequency === "month" &&
                                        "bg-purple-100/80 text-purple-800 dark:bg-purple-950 dark:text-purple-300",
                                    entry.frequency === "quarter" &&
                                        "bg-red-100/80 text-red-800 dark:bg-red-950 dark:text-red-300",
                                    entry.frequency === "year" &&
                                        "bg-yellow-100/80 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300",
                                    entry.frequency === "four-weeks" &&
                                        "bg-fuchsia-100/80 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300",
                                    entry.frequency === "two-months" &&
                                        "bg-teal-100/80 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
                                    entry.frequency === "twice-monthly" &&
                                        "bg-sky-100/80 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
                                )}
                            >
                                {PLAN_FREQUENCIES[entry.frequency]}
                            </Badge>
                        )}

                        {column === "percent" &&
                            (expenseShare === null ? (
                                <span className="whitespace-nowrap">—</span>
                            ) : (
                                <Tooltip>
                                    <TooltipTrigger
                                        render={
                                            <span className="whitespace-nowrap">
                                                {percent(expenseShare)}
                                            </span>
                                        }
                                    />

                                    <TooltipContent className="max-w-50 text-center">
                                        <p>
                                            You allocate{" "}
                                            <span className="font-semibold">
                                                {percent(expenseShare)}
                                            </span>{" "}
                                            of your budget for this item each
                                            month.
                                        </p>
                                    </TooltipContent>
                                </Tooltip>
                            ))}

                        {(column === "amount" ||
                            column === "monthly" ||
                            column === "weekly" ||
                            column === "yearly") && (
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

                            // (editor.editing && entry.budget ? (
                            //     <AmountInput
                            //         entry={entry}
                            //         period={column}
                            //         showCents={plan.editor?.showCents ?? true}
                            //     />
                            // ) : (
                            //     <span
                            //         className={cn(
                            //             "whitespace-nowrap",
                            //             entry.direction === "income" &&
                            //                 "text-emerald-700 dark:text-emerald-400",
                            //         )}
                            //     >
                            //         {entry.amount === null
                            //             ? "Not set"
                            //             : money(
                            //                   column === "amount"
                            //                       ? entry.amount
                            //                       : (entry.amount *
                            //                             ANNUAL_PAYMENTS[
                            //                                 entry.frequency
                            //                             ]) /
                            //                             periodFactor[column],
                            //                   entry.currency,
                            //                   !(plan.editor?.showCents ?? true),
                            //               )}
                            //     </span>
                            //)
                        )}
                        {column === "account" &&
                            (account ? (
                                <span className="flex min-w-36 max-w-56 items-center gap-1">
                                    <BankLogo
                                        src={account.institutionLogo}
                                        containerClassName="size-5 rounded-full"
                                        className="size-4 rounded-full"
                                        iconClassName="size-3"
                                    />
                                    <span
                                        className="truncate"
                                        title={account.name}
                                    >
                                        {account.name}
                                    </span>
                                </span>
                            ) : (
                                <span className="whitespace-nowrap text-kumo-subtle">
                                    Not assigned
                                </span>
                            ))}
                        {column === "priority" &&
                            (entry.direction === "income" ? (
                                <span className="text-center text-kumo-subtle">
                                    —
                                </span>
                            ) : (
                                <Badge
                                    className={cn(
                                        "flex items-center gap-1 whitespace-nowrap rounded-full border-2 font-medium text-xs",
                                        entry.priority === "essential" &&
                                            "border-pink-100 bg-white text-pink-800 dark:bg-pink-950/80 dark:text-pink-300",
                                        entry.priority === "important" &&
                                            "border-amber-100 bg-white text-amber-800 dark:bg-amber-950/80 dark:text-amber-300",
                                        entry.priority === "flexible" &&
                                            "border-blue-100 bg-white text-blue-800 dark:bg-blue-950/80 dark:text-blue-300",
                                        entry.priority === "optional" &&
                                            "border-gray-100 bg-white text-gray-800 dark:bg-gray-950/80 dark:text-gray-300",
                                    )}
                                >
                                    <PriorityIcon
                                        stroke={2}
                                        className="size-4"
                                    />
                                    {
                                        BUDGET_PRIORITIES[
                                            entry.priority ?? "flexible"
                                        ]
                                    }
                                </Badge>
                            ))}
                        {column === "status" &&
                            (entry.direction === "income" ? (
                                <span className="text-center text-kumo-subtle">
                                    —
                                </span>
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
                );
            })}

            <td className="w-12 px-1 py-1">
                <div className="flex flex-row items-center gap-0.5">
                    <BudgetGridRowActions entry={entry} />
                </div>
            </td>
        </tr>
    );
}

function capitalizeFirstLetter(str: string) {
    if (!str) return ""; // Handle empty strings
    return str.charAt(0).toUpperCase() + str.slice(1);
}
