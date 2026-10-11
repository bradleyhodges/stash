import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/database/budget/allocation-types";
import type { PlanSource } from "@repo/database/budget/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconSearch } from "@tabler/icons-react";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";

export const planSources: Record<PlanSource, string> = {
    employment: "Employment",
    rental: "Rental income",
    liability: "Loan repayments",
    budget: "Other income & spending",
};

export interface BudgetItemFilters {
    search: string;
    source: string;
    category: string;
    account: string;
}

export function BudgetFilters({
    filters,
    entries,
    accounts,
    count,
    hasFilters,
    onChange,
    onReset,
}: {
    filters: BudgetItemFilters;
    entries: RoutedEntry[];
    accounts: AllocationPlan["accounts"];
    count: number;
    hasFilters: boolean;
    onChange: (field: keyof BudgetItemFilters, value: string) => void;
    onReset: () => void;
}) {
    return (
        <div className="flex flex-wrap items-center gap-3 border-kumo-line border-b p-4">
            <Field
                name="budgetSearch"
                label="Search your plan"
                showLabel={false}
                type="search"
                placeholder="Search your plan…"
                value={filters.search}
                onChange={(event) => onChange("search", event.target.value)}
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
                value={filters.source}
                onValueChange={(value) => onChange("source", String(value))}
                items={[
                    { value: "all", label: "All sources" },
                    ...Object.entries(planSources).map(([value, label]) => ({
                        value,
                        label,
                    })),
                ]}
                containerClassName="min-w-44"
            />
            <ListSelectField
                label="Budget category"
                showLabel={false}
                value={filters.category}
                onValueChange={(value) => onChange("category", String(value))}
                items={[
                    { value: "all", label: "All categories" },
                    ...[...new Set(entries.map((entry) => entry.category))]
                        .sort()
                        .map((value) => ({ value, label: value })),
                ]}
                containerClassName="min-w-44"
            />
            <ListSelectField
                label="Budget account"
                showLabel={false}
                value={filters.account}
                onValueChange={(value) => onChange("account", String(value))}
                items={[
                    { value: "all", label: "All accounts" },
                    { value: "unassigned", label: "Needs an account" },
                    ...accounts
                        .filter((account) =>
                            entries.some(
                                (entry) => entry.accountId === account.id,
                            ),
                        )
                        .map((account) => ({
                            value: account.id,
                            label: account.name,
                        })),
                ]}
                containerClassName="min-w-44"
            />
            {hasFilters && (
                <Button variant="ghost" size="sm" onClick={onReset}>
                    Clear filters
                </Button>
            )}
            <span
                className="text-kumo-subtle text-sm tabular-nums sm:ml-auto"
                role="status"
            >
                {count} {count === 1 ? "item" : "items"}
            </span>
        </div>
    );
}
