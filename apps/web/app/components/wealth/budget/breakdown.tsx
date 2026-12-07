"use client";

import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import dynamic from "next/dynamic";
import { type ReactElement, type ReactNode, useMemo, useState } from "react";
import { money } from "@/lib/wealth/format";
import { ListSelectField } from "../forms/select-field";
import { AccountLabel } from "../shared/account-label";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import type { BreakdownRow } from "./breakdown-ring";

const SLICE_COLOURS = [
    "#114df7",
    "#0d9488",
    "#0891b2",
    "#d97706",
    "#64748b",
    "#1e40af",
    "#94a3b8",
];

// The fixed-size chart frame and legend render while a funded budget loads the plotting code.
const BudgetBreakdownRing = dynamic(() => import("./breakdown-ring"), {
    loading: () => null,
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
    const compactFormatter = useMemo(
        () =>
            new Intl.NumberFormat("en-AU", {
                style: "currency",
                currency: plan.currency,
                notation: "compact",
                maximumFractionDigits: 1,
            }),
        [plan.currency],
    );
    const totals = new Map<string, BreakdownRow>();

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
    for (const entry of plan.entries)
        if (
            entry.active &&
            entry.direction === "expense" &&
            entry.currency === plan.currency &&
            (entry.monthlyAmount ?? 0) > 0
        )
            add(entry.category, entry.accountId, entry.monthlyAmount ?? 0);
    for (const allocation of plan.allocations)
        if (
            (allocation.currency ?? plan.currency) === plan.currency &&
            (allocation.monthlyAmount ?? 0) > 0
        )
            add("Savings", allocation.accountId, allocation.monthlyAmount ?? 0);
    const all = [...totals.values()].sort((a, b) => b.amount - a.amount);
    const rows =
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
                    <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
                        <div
                            className="relative size-44 shrink-0"
                            aria-hidden="true"
                        >
                            <BudgetBreakdownRing
                                rows={rows}
                                colours={SLICE_COLOURS}
                            />

                            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                                <span className="text-xs text-kumo-subtle">
                                    Allocated / month
                                </span>

                                <strong className="mt-1 text-xl tabular-nums">
                                    {compactFormatter.format(total)}
                                </strong>
                            </div>
                        </div>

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

                <p className="text-sm text-kumo-subtle">
                    Planned expenses{" "}
                    {money(plan.monthlyExpenses, plan.currency)} · Savings{" "}
                    {money(plan.monthlySavings, plan.currency)}
                </p>
            </SectionContent>
        </Section>
    );
};
