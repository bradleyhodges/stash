"use client";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";

import { Button } from "@repo/design-system/components/kumo/components/button";

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";

import { Tabs } from "@repo/design-system/components/tabs";

import {
    IconArchive,
    IconChevronRight,
    IconPencil,
    IconSearch,
    IconWallet,
} from "@tabler/icons-react";

import { useState } from "react";

import { useWealth, useWealthCommand } from "@/lib/wealth/client";

import { dateLabel, money } from "@/lib/wealth/format";

import {
    budgetGroups,
    FREQUENCY_LABELS,
    monthlyAmount,
} from "@/lib/wealth/presentation";

import type { Budget, Frequency } from "@/lib/wealth/types";

import { BudgetInsights } from "./budget-insights";

import { CollectionFooter } from "./collection-footer";

import { CurrencyField, RecurringAmount } from "./common-fields";

import {
    EntryDialog,
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    ListSelectField,
    SelectField,
    today,
} from "./form";

import { ViewTabsList, ViewTabsPanel } from "./view-tabs";

import styles from "./wealth-visuals.module.css";

import {
    EmptyState,
    LoadState,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "./workspace";

export function BudgetView() {
    const [page, setPage] = useState(1);

    const [direction, setDirection] = useState<Budget["direction"]>("expense");

    const [search, setSearch] = useState("");

    const [frequency, setFrequency] = useState("all");

    const query = useWealth(page);

    const data = query.data;

    const items =
        data?.budgets.filter((item) => item.direction === direction) ?? [];

    const filtered = items.filter(
        (item) =>
            item.name
                .toLocaleLowerCase()
                .includes(search.trim().toLocaleLowerCase()) &&
            (frequency === "all" || item.frequency === frequency),
    );

    const groups = budgetGroups(filtered);

    const hasFilters = search.length > 0 || frequency !== "all";

    const resetFilters = () => {
        setSearch("");
        setFrequency("all");
    };

    return (
        <Workspace
            refined
            title="Budget"
            icon={<IconWallet aria-hidden="true" />}
            description="A clear monthly plan for the money coming in and going out."
            actions={<BudgetDialog direction={direction} />}
        >
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <BudgetInsights
                        items={data.budgets}
                        partial={
                            data.pagination.budgets.total > data.budgets.length
                        }
                    />
                    <Section
                        title="Your plan"
                        description="Grouped by payment frequency. Open a group to see the details."
                        actions={
                            <TextLink href="/bills">
                                Open bills calendar
                            </TextLink>
                        }
                        className="space-y-0! p-0!"
                    >
                        <Tabs
                            value={direction}
                            onValueChange={(value) => {
                                setDirection(value as Budget["direction"]);
                                resetFilters();
                            }}
                        >
                            <div className="px-4">
                                <ViewTabsList
                                    label="Budget direction"
                                    items={[
                                        { value: "expense", label: "Spending" },

                                        { value: "income", label: "Income" },
                                    ]}
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-3 border-kumo-line border-b p-4">
                                <Field
                                    name="budgetSearch"
                                    label="Search budget items"
                                    showLabel={false}
                                    type="search"
                                    placeholder="Search your plan…"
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
                                    label="Payment frequency"
                                    showLabel={false}
                                    value={frequency}
                                    onValueChange={(value) =>
                                        setFrequency(String(value))
                                    }
                                    items={[
                                        {
                                            value: "all",
                                            label: "All frequencies",
                                        },
                                        ...Object.entries(FREQUENCY_LABELS).map(
                                            ([value, label]) => ({
                                                value,
                                                label,
                                            }),
                                        ),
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
                                    className="text-kumo-subtle text-sm tabular-nums sm:ml-auto"
                                    role="status"
                                >
                                    {filtered.length} of {items.length} items on
                                    this page
                                </span>
                            </div>
                            <ViewTabsPanel value={direction}>
                                {groups.length ? (
                                    <div className="space-y-2 p-2">
                                        {groups.map((group) => (
                                            <Collapsible
                                                key={group.key}
                                                defaultOpen
                                                className="group overflow-hidden rounded-lg border border-kumo-line"
                                            >
                                                <CollapsibleTrigger className="flex min-h-10 min-h-14 w-full cursor-pointer list-none flex-wrap items-center gap-2 bg-kumo-tint/50 px-3 py-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
                                                    <IconChevronRight
                                                        aria-hidden="true"
                                                        className={`${styles.chevron} size-4 shrink-0 text-kumo-subtle group-data-open:rotate-90`}
                                                    />
                                                    <span className="font-semibold">
                                                        {
                                                            FREQUENCY_LABELS[
                                                                group.frequency
                                                            ]
                                                        }
                                                    </span>
                                                    <span className="rounded border border-kumo-line bg-background px-1.5 text-kumo-subtle text-sm tabular-nums">
                                                        {group.items.length}
                                                    </span>
                                                    <span className="text-kumo-subtle text-sm">
                                                        {group.currency}
                                                    </span>
                                                    <span className="ml-auto text-right text-sm">
                                                        <span className="font-medium tabular-nums">
                                                            {money(
                                                                group.monthly,
                                                                group.currency,
                                                            )}
                                                        </span>
                                                        <span className="text-kumo-subtle">
                                                            {" "}
                                                            / month
                                                        </span>
                                                    </span>
                                                </CollapsibleTrigger>
                                                <CollapsibleContent keepMounted>
                                                    <Table>
                                                        <TableHeader>
                                                            <TableRow>
                                                                <TableHead>
                                                                    Item
                                                                </TableHead>
                                                                <TableHead className="text-right">
                                                                    Each payment
                                                                </TableHead>
                                                                <TableHead className="text-right">
                                                                    Monthly
                                                                    equivalent
                                                                </TableHead>
                                                                <TableHead>
                                                                    Schedule
                                                                    anchor
                                                                </TableHead>
                                                                <TableHead>
                                                                    <span className="sr-only">
                                                                        Actions
                                                                    </span>
                                                                </TableHead>
                                                            </TableRow>
                                                        </TableHeader>
                                                        <TableBody>
                                                            {group.items.map(
                                                                (item) => (
                                                                    <TableRow
                                                                        key={
                                                                            item.id
                                                                        }
                                                                    >
                                                                        <TableCell className="min-w-40 font-medium">
                                                                            {
                                                                                item.name
                                                                            }
                                                                        </TableCell>
                                                                        <TableCell className="text-right tabular-nums">
                                                                            {money(
                                                                                item.amount,
                                                                                item.currency,
                                                                            )}
                                                                        </TableCell>
                                                                        <TableCell className="text-right tabular-nums">
                                                                            {money(
                                                                                monthlyAmount(
                                                                                    item,
                                                                                ),
                                                                                item.currency,
                                                                            )}
                                                                        </TableCell>
                                                                        <TableCell className="whitespace-nowrap text-kumo-subtle">
                                                                            {dateLabel(
                                                                                item.nextDue,
                                                                            )}
                                                                        </TableCell>
                                                                        <TableCell>
                                                                            <div className="flex justify-end gap-1">
                                                                                <BudgetDialog
                                                                                    budget={
                                                                                        item
                                                                                    }
                                                                                />
                                                                                <ArchiveBudget
                                                                                    budget={
                                                                                        item
                                                                                    }
                                                                                />
                                                                            </div>
                                                                        </TableCell>
                                                                    </TableRow>
                                                                ),
                                                            )}
                                                        </TableBody>
                                                    </Table>
                                                </CollapsibleContent>
                                            </Collapsible>
                                        ))}
                                    </div>
                                ) : (
                                    <EmptyState
                                        title={
                                            hasFilters
                                                ? "No matching budget items"
                                                : direction === "expense"
                                                  ? "Start with your regular expenses"
                                                  : "Add your regular income"
                                        }
                                        description={
                                            hasFilters
                                                ? "Try another name or payment frequency. Your plan totals above still include every item on this page."
                                                : direction === "expense"
                                                  ? "Rent, insurance, subscriptions and groceries all fit here. Add them at the frequency you actually pay."
                                                  : "Plan for salary, rental income and regular side income at the frequency you receive it."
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
                                                <BudgetDialog
                                                    direction={direction}
                                                />
                                            )
                                        }
                                    />
                                )}
                            </ViewTabsPanel>
                        </Tabs>
                        <CollectionFooter
                            {...data.pagination.budgets}
                            onPage={(value) => {
                                setPage(value);
                                resetFilters();
                            }}
                        />
                    </Section>
                    <Notice>
                        Planned amounts are separate from actual bank
                        transactions. The schedule anchor is the date your
                        recurring schedule starts; open the bills calendar for
                        upcoming payments.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

export function BudgetDialog({
    budget,

    direction = "expense",
}: {
    budget?: Budget;

    direction?: Budget["direction"];
}) {
    const save = useWealthCommand();

    return (
        <EntryDialog
            title={budget ? "Edit budget item" : "Add budget item"}
            trigger={
                budget ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${budget.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) => {
                const input = {
                    name: fieldText(form, "name"),

                    direction: fieldText(
                        form,

                        "direction",
                    ) as Budget["direction"],

                    amount: fieldNumber(form, "amount"),

                    currency: fieldText(form, "currency"),

                    frequency: fieldText(form, "frequency") as Frequency,

                    nextDue: fieldText(form, "nextDue"),
                };

                return save(
                    budget
                        ? {
                              action: "budget.update",

                              id: budget.id,

                              budget: input,

                              requestId,
                          }
                        : { action: "budget.create", budget: input, requestId },
                );
            }}
        >
            <Field
                name="name"
                label="Name"
                maxLength={160}
                defaultValue={budget?.name}
                placeholder="e.g. Electricity"
                required
            />
            <FormGrid>
                <SelectField
                    name="direction"
                    label="Type"
                    defaultValue={budget?.direction ?? direction}
                >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                </SelectField>
                <RecurringAmount
                    name="amount"
                    label="Amount"
                    frequency={budget?.frequency}
                    defaultValue={budget?.amount}
                    min="0.01"
                />
            </FormGrid>
            <FormGrid>
                <CurrencyField value={budget?.currency} />
                <Field
                    name="nextDue"
                    label="Next due date"
                    type="date"
                    defaultValue={budget?.nextDue ?? today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
}

function ArchiveBudget({ budget }: { budget: Budget }) {
    const save = useWealthCommand();

    return (
        <EntryDialog
            title={`Archive ${budget.name}`}
            description="This removes future planned occurrences from the calendar. Past bank transactions are unchanged."
            submitLabel="Archive item"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Archive ${budget.name}`}
                    icon={<IconArchive className="size-4" />}
                />
            }
            onSubmit={(_, requestId) =>
                save({ action: "budget.archive", id: budget.id, requestId })
            }
        >
            <p className="text-sm">
                {money(budget.amount, budget.currency)} / {budget.frequency}
            </p>
        </EntryDialog>
    );
}
