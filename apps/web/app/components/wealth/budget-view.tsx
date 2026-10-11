"use client";
import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/database/budget/allocation-types";
import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import type { PlanSource } from "@repo/database/budget/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import {
    IconArchive,
    IconArrowUpRight,
    IconPencil,
    IconSearch,
    IconWallet,
} from "@tabler/icons-react";
import { useState } from "react";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import type { Budget, Frequency } from "@/lib/wealth/types";
import { BudgetAssignmentDialog } from "./budget-assignment";
import { BudgetInsights } from "./budget-insights";
import { BudgetPayday } from "./budget-payday";
import { BudgetSavings } from "./budget-savings";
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
import { ToneBadge } from "./wealth-visuals";
import {
    EmptyState,
    LoadState,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "./workspace";

const sources: Record<PlanSource, string> = {
    employment: "Employment",
    rental: "Rental income",
    liability: "Loan repayments",
    budget: "Other income & spending",
};

export function BudgetView() {
    const query = useBudgetPlan();
    const [search, setSearch] = useState("");
    const [source, setSource] = useState("all");
    const [category, setCategory] = useState("all");
    const [account, setAccount] = useState("all");
    const [page, setPage] = useState(1);
    const data = query.data;
    const entries =
        data?.entries.filter(
            (entry) => !entry.endDate || entry.endDate >= data.asOf,
        ) ?? [];
    const filtered = entries.filter(
        (entry) =>
            (source === "all" || entry.source === source) &&
            (category === "all" || entry.category === category) &&
            (account === "all" ||
                (account === "unassigned"
                    ? !data?.accounts.some((a) => a.id === entry.accountId)
                    : entry.accountId === account)) &&
            `${entry.name} ${entry.detail} ${entry.category} ${entry.merchant} ${data?.accounts.find((a) => a.id === entry.accountId)?.name ?? ""}`
                .toLocaleLowerCase()
                .includes(search.trim().toLocaleLowerCase()),
    );
    const visible = filtered.slice((page - 1) * 50, page * 50);
    const hasFilters =
        search !== "" ||
        source !== "all" ||
        category !== "all" ||
        account !== "all";
    const reset = () => {
        setSearch("");
        setSource("all");
        setCategory("all");
        setAccount("all");
        setPage(1);
    };
    const linkedCount = entries.filter(
        (entry) => entry.source !== "budget",
    ).length;

    return (
        <Workspace
            refined
            title="Budget"
            icon={<IconWallet aria-hidden="true" />}
            actions={<BudgetDialog />}
        >
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {query.error && (
                        <Notice>
                            Your plan could not be refreshed. These are the last
                            loaded amounts.{" "}
                            <Button
                                variant="ghost"
                                onClick={() => void query.refetch()}
                            >
                                Try again
                            </Button>
                        </Notice>
                    )}
                    <BudgetInsights plan={data} />

                    <Section
                        title="One connected plan"
                        description="Income and repayments update from their original records. Organise each item by category and the account it uses."
                        actions={
                            <TextLink href="/bills">
                                Open bills calendar
                            </TextLink>
                        }
                        className="space-y-0! p-0!"
                    >
                        <div className="flex flex-wrap items-center gap-3 border-kumo-line border-b px-4 py-3 text-sm">
                            <ToneBadge tone="blue">
                                {linkedCount} linked{" "}
                                {linkedCount === 1 ? "source" : "sources"}
                            </ToneBadge>
                            <span className="text-kumo-subtle">
                                Manage{" "}
                                <TextLink href="/income">income</TextLink> or{" "}
                                <TextLink href="/liabilities">
                                    loan repayments
                                </TextLink>{" "}
                                at the source.
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 border-kumo-line border-b p-4">
                            <Field
                                name="budgetSearch"
                                label="Search your plan"
                                showLabel={false}
                                type="search"
                                placeholder="Search your plan…"
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.target.value);
                                    setPage(1);
                                }}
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
                                label="Plan source"
                                showLabel={false}
                                value={source}
                                onValueChange={(value) => {
                                    setSource(String(value));
                                    setPage(1);
                                }}
                                items={[
                                    { value: "all", label: "All sources" },
                                    ...Object.entries(sources).map(
                                        ([value, label]) => ({ value, label }),
                                    ),
                                ]}
                                containerClassName="min-w-44"
                            />
                            <ListSelectField
                                label="Budget category"
                                showLabel={false}
                                value={category}
                                onValueChange={(value) => {
                                    setCategory(String(value));
                                    setPage(1);
                                }}
                                items={[
                                    { value: "all", label: "All categories" },
                                    ...[
                                        ...new Set(
                                            entries.map((e) => e.category),
                                        ),
                                    ]
                                        .sort()
                                        .map((value) => ({
                                            value,
                                            label: value,
                                        })),
                                ]}
                                containerClassName="min-w-44"
                            />
                            <ListSelectField
                                label="Budget account"
                                showLabel={false}
                                value={account}
                                onValueChange={(value) => {
                                    setAccount(String(value));
                                    setPage(1);
                                }}
                                items={[
                                    { value: "all", label: "All accounts" },
                                    {
                                        value: "unassigned",
                                        label: "Needs an account",
                                    },
                                    ...data.accounts
                                        .filter((a) =>
                                            entries.some(
                                                (e) => e.accountId === a.id,
                                            ),
                                        )
                                        .map((a) => ({
                                            value: a.id,
                                            label: a.name,
                                        })),
                                ]}
                                containerClassName="min-w-44"
                            />
                            {hasFilters && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={reset}
                                >
                                    Clear filters
                                </Button>
                            )}
                            <span
                                className="text-kumo-subtle text-sm tabular-nums sm:ml-auto"
                                role="status"
                            >
                                {filtered.length}{" "}
                                {filtered.length === 1 ? "item" : "items"}
                            </span>
                        </div>
                        {visible.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>
                                            Income or commitment
                                        </TableHead>
                                        <TableHead>Category</TableHead>
                                        <TableHead>Account</TableHead>
                                        <TableHead className="text-right">
                                            Each payment
                                        </TableHead>
                                        <TableHead className="text-right">
                                            Monthly average
                                        </TableHead>
                                        <TableHead>
                                            <span className="sr-only">
                                                Manage
                                            </span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {visible.map((entry) => (
                                        <PlanRow
                                            key={entry.id}
                                            entry={entry}
                                            plan={data}
                                        />
                                    ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <EmptyState
                                title={
                                    hasFilters
                                        ? "No matching items"
                                        : "Bring your money into view"
                                }
                                description={
                                    hasFilters
                                        ? "Try another name or source. The summary still includes your entire current plan."
                                        : "Set up employment and rental income in Income, add loans in Liabilities, then budget for everyday costs here."
                                }
                                action={
                                    hasFilters ? (
                                        <Button
                                            variant="secondary"
                                            onClick={reset}
                                        >
                                            Clear filters
                                        </Button>
                                    ) : (
                                        <TextLink href="/income">
                                            Set up your income
                                        </TextLink>
                                    )
                                }
                            />
                        )}
                        <CollectionFooter
                            page={page}
                            visible={visible.length}
                            total={filtered.length}
                            hasMore={page * 50 < filtered.length}
                            onPage={setPage}
                        />
                    </Section>
                    <div className="grid items-start gap-5 xl:grid-cols-2">
                        <BudgetSavings plan={data} />
                        <BudgetPayday plan={data} />
                    </div>
                    <Notice>
                        Loan repayments include principal and interest. Rent is
                        shown before property costs and tax. Add those costs and
                        everyday spending as needed. Existing manual items are
                        kept: archive any that duplicate a linked source above.
                        Actual transactions remain separate in{" "}
                        <TextLink href="/transactions">Transactions</TextLink>.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

function PlanRow({
    entry,
    plan,
}: {
    entry: RoutedEntry;
    plan: AllocationPlan;
}) {
    return (
        <TableRow>
            <TableCell className="min-w-56 max-w-sm">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                    {entry.name}
                    {!entry.active && (
                        <ToneBadge tone="blue">Upcoming</ToneBadge>
                    )}
                    {entry.issue && (
                        <ToneBadge tone="amber">Needs attention</ToneBadge>
                    )}
                </div>
                <p className="mt-1 text-kumo-subtle text-sm leading-5">
                    {entry.issue ??
                        (entry.merchant
                            ? `${entry.merchant} · ${entry.detail}`
                            : entry.detail)}
                </p>
                {!entry.schedule && !entry.issue && (
                    <p className="mt-1 text-kumo-subtle text-sm">
                        Add a payment date to include it in the calendar.
                    </p>
                )}
            </TableCell>
            <TableCell className="text-kumo-subtle text-sm">
                {entry.category}
                {sources[entry.source] !== entry.category && (
                    <p className="mt-1 text-xs">{sources[entry.source]}</p>
                )}
            </TableCell>
            <TableCell className="min-w-40 max-w-56 text-sm">
                {plan.accounts.find(
                    (a) =>
                        a.id === entry.accountId &&
                        a.currency === entry.currency,
                )?.name ?? (
                    <span className="text-kumo-subtle">Not assigned</span>
                )}
            </TableCell>
            <TableCell className="whitespace-nowrap text-right tabular-nums">
                {entry.amount === null
                    ? "Not set"
                    : money(entry.amount, entry.currency)}
                <div className="mt-1 text-kumo-subtle text-sm">
                    {PLAN_FREQUENCIES[entry.frequency]}
                </div>
            </TableCell>
            <TableCell
                className={`whitespace-nowrap text-right font-medium tabular-nums ${entry.direction === "income" ? "text-emerald-700 dark:text-emerald-400" : ""}`}
            >
                {entry.monthlyAmount === null
                    ? "Not available"
                    : `${entry.direction === "income" ? "+" : "−"}${money(entry.monthlyAmount, entry.currency)}`}
            </TableCell>
            <TableCell>
                <div className="flex items-center justify-end gap-1">
                    <BudgetAssignmentDialog entry={entry} plan={plan} />
                    {entry.budget ? (
                        <div className="flex justify-end gap-1">
                            <BudgetDialog budget={entry.budget} />
                            <ArchiveBudget budget={entry.budget} />
                        </div>
                    ) : (
                        <TextLink href={entry.href}>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                                Manage
                                <IconArrowUpRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </span>
                        </TextLink>
                    )}
                </div>
            </TableCell>
        </TableRow>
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
            description="Employment, rental income and loan repayments are already included automatically. Add everyday spending, bills and other income here."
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
                    <option value="income">Other income</option>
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
