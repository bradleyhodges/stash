import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import {
    BUDGET_PRIORITIES,
    type BudgetPriority,
} from "@repo/database/budget/editor-types";
import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import type { PlanSource } from "@repo/database/budget/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    IconCreditCard,
    IconHome,
    IconSearch,
    IconTie,
    IconWallet,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import {
    type BudgetItemFilters,
    budgetGroups,
    initialBudgetFilters,
} from "@/lib/wealth/budget-view";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";
import { AccountLabel } from "../shared/account-label";
import { BudgetPriorityIcon } from "./priority-icon";

export const planSources: Record<
    PlanSource,
    { label: string; icon: ReactNode }
> = {
    employment: {
        label: "Employment",
        icon: <IconTie />,
    },
    rental: {
        label: "Rental income",
        icon: <IconHome />,
    },
    liability: {
        label: "Loan repayments",
        icon: <IconCreditCard />,
    },
    budget: {
        label: "Other income & spending",
        icon: <IconWallet />,
    },
};

export function BudgetFilters({
    filters,
    plan,
    onChange,
    onReset,
}: {
    filters: BudgetItemFilters;
    plan: AllocationPlan;
    onChange: (field: keyof BudgetItemFilters, value: string) => void;
    onReset: () => void;
}) {
    const choices = [
        {
            key: "category" as const,
            label: "Categories",
            all: "All categories",
            items: budgetGroups(plan, [], [], initialBudgetFilters, null, false)
                .sort((a, b) =>
                    a.income !== b.income
                        ? a.income
                            ? -1
                            : 1
                        : a.category.localeCompare(b.category),
                )
                .map((group) => ({ value: group.id, label: group.category })),
        },
        {
            key: "cadence" as const,
            label: "Cadence",
            all: "All cadence",
            items: Object.entries(PLAN_FREQUENCIES).map(([value, label]) => ({
                value,
                label,
            })),
        },
        {
            key: "priority" as const,
            label: "Priority",
            all: "All priorities",
            items: Object.entries(BUDGET_PRIORITIES).map(([value, label]) => ({
                value,
                label,
                icon: <BudgetPriorityIcon priority={value as BudgetPriority} />,
            })),
        },
        {
            key: "account" as const,
            label: "Account",
            all: "All accounts",
            items: [
                { value: "unassigned", label: "Not assigned" },
                ...[...plan.accounts]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((account) => ({
                        value: account.id,
                        label: account.name,
                    })),
            ],
        },
    ];
    const filtered =
        filters.search !== "" ||
        choices.some((choice) => filters[choice.key] !== "all");
    return (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Field
                name="budgetSearch"
                label="Search budget items"
                showLabel={false}
                type="search"
                placeholder="Search items, merchants or accounts…"
                value={filters.search}
                onChange={(event) => onChange("search", event.target.value)}
                className="h-10 pl-9"
                containerClassName="min-w-48 flex-1 basis-full sm:basis-52"
                icon={
                    <IconSearch
                        aria-hidden="true"
                        className="pointer-events-none absolute top-3 left-3 z-10 size-4 text-kumo-subtle"
                    />
                }
            />
            {choices.map((choice) => (
                <ListSelectField
                    key={choice.key}
                    renderItem={
                        choice.key === "account"
                            ? (item) =>
                                  item.value && item.value !== "unassigned" ? (
                                      <AccountLabel
                                          name={item.label}
                                          logo={
                                              plan.accounts.find(
                                                  (account) =>
                                                      account.id === item.value,
                                              )?.institutionLogo
                                          }
                                      />
                                  ) : (
                                      item.label
                                  )
                            : undefined
                    }
                    label={choice.label}
                    showLabel={false}
                    value={
                        filters[choice.key] === "all"
                            ? null
                            : filters[choice.key]
                    }
                    onValueChange={(value) =>
                        onChange(choice.key, value ?? "all")
                    }
                    items={[
                        { value: null, label: choice.all },
                        ...choice.items,
                    ]}
                    containerClassName="min-w-32 flex-1 sm:flex-none"
                    className="h-10 text-sm"
                />
            ))}
            {filtered && (
                <Button variant="ghost" onClick={onReset}>
                    Clear filters
                </Button>
            )}
        </div>
    );
}
