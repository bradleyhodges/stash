"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";

import {
    IconArchive,
    IconPencil,
    IconSearch,
    IconTarget,
} from "@tabler/icons-react";

import { useState } from "react";

import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";

import { goalProgress } from "@/lib/wealth/presentation";

import type { Goal } from "@/lib/wealth/types";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField } from "./common-fields";
import {
    EntryDialog,
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    ListSelectField,
    MoneyField,
    today,
} from "./form";
import { GoalFunding } from "./goal-funding";

import { GoalProgressCard } from "./goal-progress-card";

import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "./workspace";

export function GoalsView() {
    const [page, setPage] = useState(1);

    const [search, setSearch] = useState("");

    const [status, setStatus] = useState("all");

    const query = useWealth(page);
    const plan = useBudgetPlan();

    const data = query.data;

    const asOf = today();

    const goals = data?.goals ?? [];

    const filtered = goals.filter(
        (goal) =>
            goal.name
                .toLocaleLowerCase()
                .includes(search.trim().toLocaleLowerCase()) &&
            (status === "all" || goalProgress(goal, asOf).status === status),
    );

    const completed = goals.filter(
        (goal) => goalProgress(goal, asOf).status === "complete",
    ).length;

    const hasFilters = search.length > 0 || status !== "all";

    const resetFilters = () => {
        setSearch("");
        setStatus("all");
    };

    const partial = data ? data.pagination.goals.total > goals.length : false;

    return (
        <Workspace
            refined
            title="Savings goals"
            icon={<IconTarget aria-hidden="true" />}
            actions={<GoalDialog />}
        >
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <Section
                        title="Room to save"
                        actions={
                            <TextLink href="/budget">
                                Review your budget
                            </TextLink>
                        }
                    >
                        <p className="font-semibold text-2xl tabular-nums">
                            {plan.error
                                ? "Plan unavailable"
                                : !plan.data
                                  ? "Loading your plan…"
                                  : plan.data.monthlyUnallocated === null
                                    ? "Complete your budget"
                                    : `${money(plan.data.monthlyUnallocated)} / month`}
                        </p>
                        <p className="text-kumo-subtle text-sm leading-6">
                            {plan.data?.monthlyUnallocated !== null &&
                            (plan.data?.monthlyUnallocated ?? 0) < 0
                                ? "Your planned commitments currently exceed your income. Review the shortfall before setting new saving targets."
                                : "Income left after configured repayments, budget items and planned savings allocations. Include everyday spending first, then decide how to share this amount across your goals. This is not a separate allowance for each goal."}
                        </p>
                    </Section>
                    {goals.length > 0 && (
                        <Metrics
                            items={[
                                {
                                    label: partial
                                        ? "Goals on this page"
                                        : "Your goals",
                                    value: goals.length,
                                },

                                {
                                    label: "Still saving",
                                    value: goals.length - completed,
                                    detail: "Targets with money left to set aside",
                                },

                                {
                                    label: "Targets reached",
                                    value: completed,
                                    detail: "Saved amount covers the target",
                                },
                            ]}
                        />
                    )}
                    <Section
                        title="Your next milestones"
                        help="Saved amounts are the amounts you record for each goal. Target dates are reminders, not savings forecasts. These amounts are already part of your accounts and do not increase net worth."
                        className="space-y-0! p-0!"
                    >
                        {goals.length > 0 && (
                            <div className="flex flex-wrap items-center gap-3 border-kumo-line border-b p-4">
                                <Field
                                    name="goalSearch"
                                    label="Search savings goals"
                                    showLabel={false}
                                    type="search"
                                    placeholder="Find a goal…"
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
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
                                    value={status}
                                    onValueChange={(value) =>
                                        setStatus(String(value))
                                    }
                                    items={[
                                        { value: "all", label: "All goals" },
                                        {
                                            value: "active",
                                            label: "In progress",
                                        },
                                        {
                                            value: "complete",
                                            label: "Target reached",
                                        },
                                        {
                                            value: "overdue",
                                            label: "Past target date",
                                        },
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
                                    className="text-kumo-subtle text-sm tabular-nums sm:ml-auto"
                                >
                                    {filtered.length} of {goals.length} goals on
                                    this page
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
                                            plan.data &&
                                            goal.currency === "AUD" ? (
                                                <GoalFunding
                                                    goal={goal}
                                                    plan={plan.data}
                                                />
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
                                        ? "Try a different name or status to find the goal you’re looking for."
                                        : "Set a target, record what you’ve set aside, and see your progress without counting those savings twice in your net worth."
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
                            {...data.pagination.goals}
                            onPage={(value) => {
                                setPage(value);
                                resetFilters();
                            }}
                        />
                    </Section>
                    <Notice>
                        Goals earmark savings you already hold. They don’t
                        create additional assets or move money between accounts.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

function GoalActions({ goal }: { goal: Goal }) {
    const save = useWealthCommand();

    return (
        <>
            <GoalDialog goal={goal} />
            <EntryDialog
                title={`Archive ${goal.name}`}
                description="Remove this goal from your active list. Your bank balances are unchanged."
                submitLabel="Archive goal"
                trigger={
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Archive ${goal.name}`}
                        icon={<IconArchive className="size-4" />}
                    />
                }
                onSubmit={(_, requestId) =>
                    save({ action: "goal.archive", id: goal.id, requestId })
                }
            >
                <p className="text-sm">{goal.name}</p>
            </EntryDialog>
        </>
    );
}

function GoalDialog({ goal }: { goal?: Goal }) {
    const save = useWealthCommand();

    return (
        <EntryDialog
            title={goal ? "Update savings goal" : "Add savings goal"}
            trigger={
                goal ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${goal.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) => {
                const input = {
                    name: fieldText(form, "name"),

                    currency: fieldText(form, "currency"),

                    targetAmount: fieldNumber(form, "targetAmount"),

                    savedAmount: fieldNumber(form, "savedAmount"),

                    targetDate: fieldText(form, "targetDate") || null,
                };

                return save(
                    goal
                        ? {
                              action: "goal.update",

                              id: goal.id,

                              goal: input,

                              requestId,
                          }
                        : { action: "goal.create", goal: input, requestId },
                );
            }}
        >
            <Field
                name="name"
                label="Goal name"
                defaultValue={goal?.name}
                maxLength={160}
                required
                placeholder="e.g. Emergency fund"
            />
            <FormGrid>
                <MoneyField
                    name="targetAmount"
                    label="Target amount"
                    defaultValue={goal?.targetAmount}
                    min="0.01"
                />
                <MoneyField
                    name="savedAmount"
                    label="Already set aside"
                    defaultValue={goal?.savedAmount ?? 0}
                />
            </FormGrid>
            <FormGrid>
                <Field
                    name="targetDate"
                    label="Target date (optional)"
                    type="date"
                    defaultValue={goal?.targetDate ?? ""}
                />
                <CurrencyField value={goal?.currency} />
            </FormGrid>
        </EntryDialog>
    );
}
