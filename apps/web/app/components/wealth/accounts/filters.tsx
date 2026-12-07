import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    IconFilter,
    IconFilter2,
    IconFilterX,
    IconFoldDown,
    IconFoldUp,
} from "@tabler/icons-react";
import type { ReactElement } from "react";
import { accountTypeLabel } from "@/lib/wealth/account-view";
import type { BankAccount } from "@/lib/wealth/types";
import { Field } from "../forms/field";
import { ListSelectField } from "../forms/select-field";

const BALANCE_FILTER_OPTIONS = [
    { label: "All balances", value: null },
    { label: "Needs attention", value: "attention" },
];

export interface AccountFilters {
    search: string;
    health: "all" | "attention";
    type: string;
}

interface FormFiltersProps {
    accounts: BankAccount[];
    filters: AccountFilters;
    onChange: (filters: AccountFilters) => void;
    onReset: () => void;
    hasGroups: boolean;
    allCollapsed: boolean;
    onToggleAll: () => void;
}

/** Offers account types from the loaded page alongside balance and search filters. */
export const FormFilters = ({
    accounts,
    filters,
    onChange,
    onReset,
    hasGroups,
    allCollapsed,
    onToggleAll,
}: FormFiltersProps): ReactElement => {
    const accountTypes = [...new Set(accounts.map((account) => account.type))]
        .filter(Boolean)
        .sort((a, b) => accountTypeLabel(a).localeCompare(accountTypeLabel(b)));

    return (
        <div className="flex flex-wrap items-end gap-3 border-b border-kumo-line p-2 sm:p-3">
            <div className="flex min-w-0 flex-1 basis-full flex-wrap gap-3 xl:basis-auto">
                <Field
                    label="Search accounts on this page"
                    type="search"
                    placeholder="Filter by account, institution or currency…"
                    value={filters.search}
                    onChange={(event) =>
                        onChange({ ...filters, search: event.target.value })
                    }
                    showLabel={false}
                    icon={
                        <IconFilter2
                            stroke={2}
                            className="absolute top-2.5 left-3 z-15 size-4 text-gray-500 opacity-60"
                        />
                    }
                    className="z-10 pl-9"
                    containerClassName="min-w-0 basis-full xl:min-w-52 xl:flex-1 xl:basis-auto"
                />

                <ListSelectField
                    label="Account type"
                    groupLabel="Account type"
                    value={filters.type || null}
                    onValueChange={(value) =>
                        onChange({ ...filters, type: value ?? "" })
                    }
                    showLabel={false}
                    containerClassName="min-w-36 flex-1 xl:flex-none"
                    icon={
                        <IconFilter stroke={2} className="size-4 opacity-60" />
                    }
                    items={[
                        { label: "All types", value: null },
                        ...accountTypes.map((type) => ({
                            label: accountTypeLabel(type),
                            value: type,
                        })),
                    ]}
                />

                <ListSelectField
                    label="Balance status"
                    groupLabel="Balance status"
                    value={filters.health === "all" ? null : filters.health}
                    onValueChange={(value) =>
                        onChange({
                            ...filters,
                            health: value === "attention" ? "attention" : "all",
                        })
                    }
                    showLabel={false}
                    containerClassName="min-w-36 flex-1 xl:flex-none"
                    icon={
                        <IconFilter stroke={2} className="size-4 opacity-60" />
                    }
                    items={BALANCE_FILTER_OPTIONS}
                />
            </div>

            <div className="flex flex-wrap gap-2">
                {(filters.search ||
                    filters.type ||
                    filters.health !== "all") && (
                    <Button variant="secondary-destructive" onClick={onReset}>
                        <IconFilterX stroke={2} className="size-4 opacity-60" />

                        <span>Clear filters</span>
                    </Button>
                )}

                {hasGroups && (
                    <Button onClick={onToggleAll}>
                        {allCollapsed ? (
                            <>
                                <IconFoldDown
                                    stroke={2}
                                    className="size-4 opacity-60"
                                />

                                <span>Expand all</span>
                            </>
                        ) : (
                            <>
                                <IconFoldUp
                                    stroke={2}
                                    className="size-4 opacity-60"
                                />

                                <span>Collapse all</span>
                            </>
                        )}
                    </Button>
                )}
            </div>
        </div>
    );
};
