"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconArchive, IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import type { Goal } from "@/lib/wealth/types";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField } from "./common-fields";
import {
    EntryDialog,
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    MoneyField,
} from "./form";
import { EmptyState, LoadState, Notice, Workspace } from "./workspace";

export function GoalsView() {
    const [page, setPage] = useState(1);
    const query = useWealth(page);
    return (
        <Workspace
            title="Savings goals"
            description="Make room for what’s next, from an emergency fund to a house deposit."
            actions={<GoalDialog />}
        >
            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {query.data.goals.length ? (
                        <div className="divide-y divide-kumo-line">
                            {query.data.goals.map((goal) => (
                                <GoalRow key={goal.id} goal={goal} />
                            ))}
                        </div>
                    ) : (
                        <EmptyState
                            title="Give your savings a purpose"
                            description="Set a target, record what you’ve set aside, and see your progress without counting those savings twice in your net worth."
                            action={<GoalDialog />}
                        />
                    )}
                    <CollectionFooter
                        {...query.data.pagination.goals}
                        onPage={setPage}
                    />
                    <Notice>
                        Goals earmark savings you already hold. They don’t
                        create additional assets or move money between accounts.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

function GoalRow({ goal }: { goal: Goal }) {
    const save = useWealthCommand();
    const progress =
        goal.targetAmount > 0
            ? Math.min(100, (goal.savedAmount / goal.targetAmount) * 100)
            : 0;
    return (
        <section className="grid gap-5 py-6 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
            <div>
                <h2 className="font-semibold">{goal.name}</h2>
                <p className="mt-1 text-kumo-subtle text-sm">
                    {goal.targetDate
                        ? `Target ${dateLabel(goal.targetDate)}`
                        : "No deadline set"}
                </p>
            </div>
            <div>
                <div className="mb-2 flex justify-between gap-4 text-sm tabular-nums">
                    <span className="font-medium">
                        {money(goal.savedAmount, goal.currency)}
                    </span>
                    <span className="text-kumo-subtle">
                        of {money(goal.targetAmount, goal.currency)}
                    </span>
                </div>
                <progress
                    value={progress}
                    max={100}
                    aria-label={`${goal.name} progress`}
                    className="h-1.5 w-full overflow-hidden [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-kumo-tint [&::-webkit-progress-value]:bg-primary"
                />
                <p className="mt-1 text-kumo-subtle text-xs">
                    {progress.toFixed(0)}% saved ·{" "}
                    {money(
                        Math.max(0, goal.targetAmount - goal.savedAmount),
                        goal.currency,
                    )}{" "}
                    to go
                </p>
            </div>
            <div className="flex gap-1">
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
            </div>
        </section>
    );
}

function GoalDialog({ goal }: { goal?: Goal }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title={goal ? "Update savings goal" : "Add savings goal"}
            description="Keep your saved amount up to date as you set money aside."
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
