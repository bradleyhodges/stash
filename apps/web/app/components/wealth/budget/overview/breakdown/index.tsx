"use client";

import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import dynamic from "next/dynamic";
import { type ReactElement, type ReactNode, useState } from "react";
import { ChartLoading } from "@/app/components/loading";
import { money } from "@/lib/wealth/format";
import { ListSelectField } from "../../../forms/select-field";
import { AccountLabel } from "../../../shared/account-label";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../../shared/section";

export interface BreakdownRow {
    id: string;
    name: string;
    amount: number;
    color: string;
}

type BreakdownRowWithoutColor = Omit<BreakdownRow, "color">;

const SLICE_COLOURS = [
    "oklch(51.4% 0.222 16.935)",
    "oklch(66.6% 0.179 58.318)",
    "oklch(64.8% 0.2 131.684)",
    "oklch(70.4% 0.14 182.503)",
    "oklch(48.8% 0.243 264.376)",
    "oklch(43.2% 0.232 292.759)",
    "oklch(70.7% 0.022 261.325)",
];

// The fixed-size chart frame and legend render while a funded budget loads the plotting code.
const BudgetBreakdownChart = dynamic(() => import("./chart"), {
    loading: () => <ChartLoading className="size-44 shrink-0" round />,
});

/** Groups the plan's expenses and savings by category or account for the monthly breakdown. */
export const BudgetBreakdown = ({
    plan,
    heading,
}: {
    plan: AllocationPlan;
    heading: ReactNode;
}): ReactElement => {
    const [group, setGroup] = useState("category");
    const totals = new Map<string, BreakdownRowWithoutColor>();

    /**
     * Adds one amount to its category or to a compatible account's bucket.
     *
     * @param category - The entry's category label.
     * @param accountId - The assigned account, if any.
     * @param amount - The amount in the plan currency.
     */
    const add = (
        category: string,
        accountId: string | null,
        amount: number,
    ): void => {
        const account = plan.accounts.find(
            (a) => a.id === accountId && a.currency === plan.currency,
        );
        const id =
            group === "category" ? category : (account?.id ?? "unassigned");
        const name =
            group === "category"
                ? category
                : (account?.name ?? "Needs an account");
        totals.set(id, {
            id,
            name,
            amount: (totals.get(id)?.amount ?? 0) + amount,
        });
    };

    // Iterate over the budget's planned expenses and add them to the breakdown
    for (const entry of plan.entries) {
        if (
            entry.active &&
            entry.direction === "expense" &&
            entry.currency === plan.currency &&
            (entry.monthlyAmount ?? 0) > 0
        )
            add(entry.category, entry.accountId, entry.monthlyAmount ?? 0);
    }

    // Iterate over the budget's planned savings (allocations) and add them to the breakdown
    for (const allocation of plan.allocations) {
        if (
            (allocation.currency ?? plan.currency) === plan.currency &&
            (allocation.monthlyAmount ?? 0) > 0
        )
            add("Savings", allocation.accountId, allocation.monthlyAmount ?? 0);
    }

    // Sort the breakdown rows by amount in descending order
    const all = [...totals.values()].sort((a, b) => b.amount - a.amount);

    // If there are more than 7 rows, group the remaining rows into an "Other categories / accounts" row
    const truncatedRows =
        all.length > 7
            ? [
                  ...all.slice(0, 6),
                  {
                      id: "grouped-other",
                      name: "Other categories / accounts",
                      amount: all
                          .slice(6)
                          .reduce((sum, row) => sum + row.amount, 0),
                  },
              ]
            : all;

    // Finally, add the color to the rows
    const rows = truncatedRows.map((row, i) => ({
        ...row,
        color: SLICE_COLOURS[i % SLICE_COLOURS.length],
    }));

    // Calculate the total amount of the breakdown
    const total = all.reduce((sum, row) => sum + row.amount, 0);

    return (
        <Section>
            <SectionHeader>
                {heading}

                <ListSelectField
                    label="Breakdown grouping"
                    showLabel={false}
                    value={group}
                    onValueChange={(v) => setGroup(v ?? "category")}
                    items={[
                        { value: "category", label: "By category" },
                        { value: "account", label: "By account" },
                    ]}
                    containerClassName="min-w-36"
                />
            </SectionHeader>

            <SectionContent>
                {total > 0 ? (
                    <div className="flex flex-col items-center gap-5 @sm:flex-row @lg:flex-col @xl:flex-row">
                        <BudgetBreakdownChart
                            currency={plan.currency}
                            total={total}
                            rows={rows}
                        />

                        <dl className="w-full min-w-0 flex-1 space-y-3">
                            {rows.map((row, i) => (
                                <div
                                    key={row.id}
                                    className="flex items-start justify-between gap-3 text-sm"
                                >
                                    <dt className="flex min-w-0 items-center gap-2">
                                        <span
                                            className="size-2 shrink-0 rounded-full"
                                            style={{
                                                backgroundColor:
                                                    SLICE_COLOURS[
                                                        i % SLICE_COLOURS.length
                                                    ],
                                            }}
                                        />

                                        {group === "account" &&
                                        row.id !== "unassigned" &&
                                        row.id !== "grouped-other" ? (
                                            <AccountLabel
                                                name={row.name}
                                                logo={
                                                    plan.accounts.find(
                                                        (account) =>
                                                            account.id ===
                                                            row.id,
                                                    )?.institutionLogo
                                                }
                                            />
                                        ) : (
                                            row.name
                                        )}
                                    </dt>

                                    <dd className="shrink-0 text-right font-medium tabular-nums">
                                        {money(row.amount, plan.currency)}

                                        <span className="ml-2 font-normal text-kumo-subtle">
                                            {Math.round(
                                                (row.amount / total) * 100,
                                            )}
                                            %
                                        </span>
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                ) : (
                    <p className="py-8 text-sm text-kumo-subtle">
                        Your spending categories and savings destinations will
                        appear here as you build your plan.
                    </p>
                )}
            </SectionContent>
        </Section>
    );
};
