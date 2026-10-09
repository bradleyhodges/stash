"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/ui/table";
import { IconArchive, IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import type { Budget, Frequency } from "@/lib/wealth/types";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField, FrequencyField } from "./common-fields";
import {
    EntryDialog,
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    MoneyField,
    SelectField,
    today,
} from "./form";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "./workspace";

export const ANNUAL_PERIODS: Record<Frequency, number> = {
    week: 52,
    fortnight: 26,
    month: 12,
    quarter: 4,
    year: 1,
};

export function BudgetView() {
    const [page, setPage] = useState(1);
    const [direction, setDirection] = useState<"expense" | "income">("expense");
    const query = useWealth(page);
    const data = query.data;
    const monthly = (type: Budget["direction"]) =>
        data?.budgets
            .filter(
                (item) => item.currency === "AUD" && item.direction === type,
            )
            .reduce(
                (sum, item) =>
                    sum + (item.amount * ANNUAL_PERIODS[item.frequency]) / 12,
                0,
            ) ?? 0;
    return (
        <Workspace
            title="Budget"
            description="Give every recurring cost and income a place. Convert different payment cycles into one clear monthly plan."
            actions={<BudgetDialog />}
        >
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <Metrics
                        items={[
                            {
                                label: "Planned monthly income",
                                value: money(monthly("income")),
                            },
                            {
                                label: "Planned monthly spending",
                                value: money(monthly("expense")),
                            },
                            {
                                label: "Planned monthly surplus",
                                value: money(
                                    monthly("income") - monthly("expense"),
                                ),
                                detail: "AUD · average using 52 weeks or 26 fortnights a year",
                            },
                        ]}
                    />
                    {data.pagination.budgets.total >
                        data.pagination.budgets.limit && (
                        <Notice>
                            These budget totals cover this page. More items are
                            available below.
                        </Notice>
                    )}
                    <Section
                        title="Your plan"
                        actions={
                            <TextLink href="/bills">
                                Open bills calendar
                            </TextLink>
                        }
                    >
                        <div
                            className="flex gap-5 border-kumo-line border-b"
                            role="group"
                            aria-label="Budget direction"
                        >
                            {(["expense", "income"] as const).map((value) => (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={direction === value}
                                    aria-controls="budget-items"
                                    onClick={() => setDirection(value)}
                                    className={`border-b-2 px-1 pb-3 font-medium text-sm focus-visible:outline-2 focus-visible:outline-primary ${direction === value ? "border-primary text-primary" : "border-transparent text-kumo-subtle"}`}
                                >
                                    {value === "expense"
                                        ? "Spending"
                                        : "Income"}
                                </button>
                            ))}
                        </div>
                        <div id="budget-items">
                            {data.budgets.filter(
                                (item) => item.direction === direction,
                            ).length ? (
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Item</TableHead>
                                            <TableHead>Payment</TableHead>
                                            <TableHead>
                                                Monthly equivalent
                                            </TableHead>
                                            <TableHead>Next due</TableHead>
                                            <TableHead>
                                                <span className="sr-only">
                                                    Actions
                                                </span>
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {data.budgets
                                            .filter(
                                                (item) =>
                                                    item.direction ===
                                                    direction,
                                            )
                                            .map((item) => (
                                                <TableRow key={item.id}>
                                                    <TableCell className="font-medium">
                                                        {item.name}
                                                    </TableCell>
                                                    <TableCell className="tabular-nums">
                                                        {money(
                                                            item.amount,
                                                            item.currency,
                                                        )}{" "}
                                                        / {item.frequency}
                                                    </TableCell>
                                                    <TableCell className="tabular-nums">
                                                        {money(
                                                            (item.amount *
                                                                ANNUAL_PERIODS[
                                                                    item
                                                                        .frequency
                                                                ]) /
                                                                12,
                                                            item.currency,
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        {dateLabel(
                                                            item.nextDue,
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="flex justify-end gap-1">
                                                            <BudgetDialog
                                                                budget={item}
                                                            />
                                                            <ArchiveBudget
                                                                budget={item}
                                                            />
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                    </TableBody>
                                </Table>
                            ) : (
                                <EmptyState
                                    title={
                                        direction === "expense"
                                            ? "Start with your regular expenses"
                                            : "Add your regular income"
                                    }
                                    description={
                                        direction === "expense"
                                            ? "Rent, insurance, subscriptions and groceries all fit here. Add them at the frequency you actually pay."
                                            : "Track salary, rental income and regular side income at the frequency you receive it."
                                    }
                                    action={
                                        <BudgetDialog direction={direction} />
                                    }
                                />
                            )}
                        </div>
                        <CollectionFooter
                            {...data.pagination.budgets}
                            onPage={setPage}
                        />
                    </Section>
                    <Notice>
                        Planned amounts are separate from actual bank
                        transactions. Review transaction suggestions to turn a
                        recurring payment into a budget item.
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
            description="Use the amount and frequency you pay or receive. The calendar uses your next due date as its anchor."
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
                <MoneyField
                    name="amount"
                    label="Amount each time"
                    defaultValue={budget?.amount}
                    min="0.01"
                />
            </FormGrid>
            <FormGrid>
                <FrequencyField value={budget?.frequency} />
                <Field
                    name="nextDue"
                    label="Next due date"
                    type="date"
                    defaultValue={budget?.nextDue ?? today()}
                    required
                />
            </FormGrid>
            <CurrencyField value={budget?.currency} />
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
