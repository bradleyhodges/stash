"use client";
import type { TransactionSelection } from "@repo/database/transactions/filters";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconSearch, IconX } from "@tabler/icons-react";
import { useState } from "react";
import type { DateSelection } from "@/lib/transactions/date-range";
import type { TransactionState } from "@/lib/transactions/types";
import { Field } from "../forms/field";
import { ValidatedForm } from "../forms/validated-form";
import { AccountLabel } from "../shared/account-label";
import { TransactionDateFilter } from "./date-filter";
import { TransactionExport } from "./export";
import { TransactionSelectionFilter } from "./selection-filter";

export type TransactionFilterState = TransactionSelection &
    DateSelection & {
        page: number;
        limit: number;
        search: string;
        accounts: string[];
        categories: string[];
    };

export function TransactionFilters({
    value,
    data,
    onChange,
    busy,
}: {
    value: TransactionFilterState;
    data?: TransactionState;
    onChange: (value: TransactionFilterState) => void;
    busy: boolean;
}) {
    const [searchReset, setSearchReset] = useState(0);
    const apply = (next: Partial<TransactionFilterState>) =>
        onChange({ ...value, ...next, page: 1 });
    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
                <TransactionSearch
                    key={`${value.search}:${searchReset}`}
                    initialValue={value.search}
                    onApply={(search) => apply({ search })}
                />
                <TransactionSelectionFilter
                    label="Accounts"
                    options={(data?.accounts ?? []).map((account) => ({
                        value: account.id,
                        content: (
                            <AccountLabel
                                name={
                                    account.lastFour
                                        ? `${account.name} · ${account.lastFour}`
                                        : account.name
                                }
                                logo={account.institutionLogo}
                            />
                        ),
                        label: account.lastFour
                            ? `${account.name} · ${account.lastFour}`
                            : account.name,
                    }))}
                    value={value.accounts}
                    onApply={(accounts) => apply({ accounts, account: "" })}
                    disabled={!data}
                />
                <TransactionSelectionFilter
                    label="Categories"
                    options={[
                        ...(data?.categories ?? []).map((category) => ({
                            value: category.name,
                            label: category.name,
                            group: category.group,
                        })),
                        {
                            value: "Uncategorised",
                            label: "Uncategorised",
                            group: "Other",
                        },
                    ]}
                    value={value.categories}
                    onApply={(categories) => apply({ categories })}
                    disabled={!data}
                />
                <TransactionDateFilter
                    value={value}
                    onApply={(range) =>
                        apply({ ...range, preset: range.preset })
                    }
                />
                <TransactionExport filters={value} disabled={!data || busy} />
            </div>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-muted-foreground text-sm">
                <span role="status">
                    {busy
                        ? "Updating transactions…"
                        : data
                          ? `${data.total.toLocaleString("en-AU")} matching transactions`
                          : "Loading transactions…"}
                </span>
                {(value.accounts.length > 0 ||
                    value.categories.length > 0 ||
                    value.search ||
                    value.from ||
                    value.to) && (
                    <Button
                        variant="ghost"
                        size="sm"
                        icon={<IconX />}
                        onClick={() => {
                            setSearchReset((current) => current + 1);
                            apply({
                                search: "",
                                account: "",
                                accounts: [],
                                categories: [],
                                from: "",
                                to: "",
                                preset: undefined,
                            });
                        }}
                    >
                        Clear filters
                    </Button>
                )}
            </div>
        </div>
    );
}

/** A new applied search replaces its draft; account/date changes keep an unfinished search intact. */
function TransactionSearch({
    initialValue,
    onApply,
}: {
    initialValue: string;
    onApply: (search: string) => void;
}) {
    const [search, setSearch] = useState(initialValue);
    return (
        <ValidatedForm
            className="flex min-w-60 flex-1 items-end gap-2"
            onSubmit={() => onApply(search.trim())}
        >
            <div className="min-w-0 flex-1">
                <Field
                    label="Search transactions"
                    name="search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    maxLength={100}
                    placeholder="Merchant or description…"
                />
            </div>
            <Button
                type="submit"
                variant="secondary"
                aria-label="Search transactions"
                icon={<IconSearch />}
                shape="square"
            />
        </ValidatedForm>
    );
}
