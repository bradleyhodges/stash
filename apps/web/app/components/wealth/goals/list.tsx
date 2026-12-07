"use client";

import { Button } from "@repo/design-system/components/button";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import { IconSearch } from "@tabler/icons-react";
import type { JSX } from "react";
import { type ReactNode, useState } from "react";
import { goalProgress } from "@/lib/wealth/presentation";
import type { Goal, WealthState } from "@/lib/wealth/types";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import { GoalActions } from "./actions";
import { GoalDialog } from "./dialog";
import { GoalFunding } from "./funding";
import { GoalProgressCard } from "./progress-card";

/**
 * Filters goals by name and status while preserving collection pagination and funding data.
 *
 * @param props - The goals, their plan and the collection navigation.
 */
export const GoalsList = ({
    goals,
    plan,
    asOf,
    pagination,
    onPage,
    heading,
}: {
    goals: Goal[];
    plan?: AllocationPlan;
    asOf: string;
    pagination: WealthState["pagination"]["goals"];
    onPage: (page: number) => void;
    heading: ReactNode;
}): JSX.Element => {
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("all");
    const filtered = goals.filter(
        (goal) =>
            goal.name
                .toLocaleLowerCase()
                .includes(search.trim().toLocaleLowerCase()) &&
            (status === "all" || goalProgress(goal, asOf).status === status),
    );
    const hasFilters = search.length > 0 || status !== "all";

    /** Clears both filters so hidden goals can reappear. */
    const resetFilters = (): void => {
        setSearch("");
        setStatus("all");
    };

    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>

            <SectionContent className="space-y-0 p-0 sm:p-0">
                {goals.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3 border-b border-kumo-line p-4">
                        <Field
                            name="goalSearch"
                            label="Search savings goals"
                            showLabel={false}
                            type="search"
                            placeholder="Find a goal…"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            containerClassName="min-w-40 flex-1 sm:max-w-80"
                            className="pl-9"
                            icon={
                                <IconSearch
                                    className="pointer-events-none absolute top-2.5 left-3 size-4 text-kumo-subtle"
                                    aria-hidden="true"
                                />
                            }
                        />

                        <ListSelectField
                            label="Goal status"
                            showLabel={false}
                            value={status === "all" ? null : status}
                            onValueChange={(value) => setStatus(value ?? "all")}
                            items={[
                                { value: null, label: "All goals" },
                                { value: "active", label: "In progress" },
                                { value: "complete", label: "Target reached" },
                                { value: "overdue", label: "Past target date" },
                            ]}
                            containerClassName="min-w-40"
                        />

                        {hasFilters && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={resetFilters}
                            >
                                Clear filters
                            </Button>
                        )}

                        <span
                            role="status"
                            className="text-sm text-kumo-subtle tabular-nums sm:ml-auto"
                        >
                            {filtered.length} of {goals.length} goals on this
                            page
                        </span>
                    </div>
                )}

                {filtered.length ? (
                    <div className="grid gap-4 p-3 sm:p-4 xl:grid-cols-2">
                        {filtered.map((goal) => (
                            <GoalProgressCard
                                key={goal.id}
                                goal={goal}
                                asOf={asOf}
                                actions={<GoalActions goal={goal} />}
                                funding={
                                    plan && goal.currency === plan.currency ? (
                                        <GoalFunding goal={goal} plan={plan} />
                                    ) : undefined
                                }
                            />
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        title={
                            hasFilters
                                ? "No goals match these filters"
                                : "Give your savings a purpose"
                        }
                        description={
                            hasFilters
                                ? "Try a different name or status to find the goal you're looking for."
                                : "Set a target, record what you've set aside, and see your progress without counting those savings twice in your net worth."
                        }
                        action={
                            hasFilters ? (
                                <Button
                                    variant="secondary"
                                    onClick={resetFilters}
                                >
                                    Clear filters
                                </Button>
                            ) : (
                                <GoalDialog />
                            )
                        }
                    />
                )}

                <CollectionFooter
                    {...pagination}
                    onPage={(value) => {
                        onPage(value);
                        resetFilters();
                    }}
                />
            </SectionContent>
        </Section>
    );
};
