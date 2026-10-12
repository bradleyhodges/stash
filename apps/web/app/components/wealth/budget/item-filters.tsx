import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/database/budget/allocation-types";
import type { PlanSource } from "@repo/database/budget/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconFilter, IconSearch } from "@tabler/icons-react";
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
        <div className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-0 flex-1 basis-full flex-wrap gap-3 xl:basis-auto">
                <Field
                    name="budgetSearch"
                    label="Search your plan"
                    showLabel={false}
                    type="search"
                    placeholder="Search items, merchants, or accounts..."
                    value={filters.search}
                    onChange={(event) => onChange("search", event.target.value)}
                    className="z-10 pl-9"
                    containerClassName="min-w-0 basis-full xl:min-w-36 max-w-md xl:flex-1 xl:basis-auto"
                    icon={
                        <IconSearch
                            stroke={2}
                            className="absolute top-2.5 left-3 z-5 size-4 opacity-60"
                        />
                    }
                />

                <ListSelectField
                    label="Plan source"
                    showLabel={false}
                    value={filters.source === "all" ? null : filters.source}
                    onValueChange={(value) =>
                        onChange("source", value ?? "all")
                    }
                    items={[
                        { value: null, label: "All sources" },
                        ...Object.entries(planSources).map(
                            ([value, label]) => ({
                                value,
                                label,
                            }),
                        ),
                    ]}
                    icon={
                        <IconFilter stroke={2} className="size-4 opacity-60" />
                    }
                    containerClassName="min-w-36 flex-1 xl:flex-none"
                />

                <ListSelectField
                    label="Budget category"
                    showLabel={false}
                    value={filters.category === "all" ? null : filters.category}
                    onValueChange={(value) =>
                        onChange("category", value ?? "all")
                    }
                    items={[
                        { value: null, label: "All categories" },
                        ...[...new Set(entries.map((entry) => entry.category))]
                            .sort()
                            .map((value) => ({ value, label: value })),
                    ]}
                    icon={
                        <IconFilter stroke={2} className="size-4 opacity-60" />
                    }
                    containerClassName="min-w-36 flex-1 xl:flex-none"
                />
                <ListSelectField
                    label="Budget account"
                    showLabel={false}
                    value={filters.account === "all" ? null : filters.account}
                    onValueChange={(value) =>
                        onChange("account", value ?? "all")
                    }
                    items={[
                        { value: null, label: "All accounts" },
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
                    icon={
                        <IconFilter stroke={2} className="size-4 opacity-60" />
                    }
                    containerClassName="min-w-36 flex-1 xl:flex-none"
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
        </div>
    );
}
