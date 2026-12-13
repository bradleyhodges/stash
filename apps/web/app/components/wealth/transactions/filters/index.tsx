"use client";

import type { TransactionSelection } from "@repo/database/transactions/filters";
import { Button } from "@repo/design-system/components/button";
import { IconSearch, IconX } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import { Field } from "@/app/components/wealth/forms/field";
import { ValidatedForm } from "@/app/components/wealth/forms/validated-form";
import { AccountLabel } from "@/app/components/wealth/shared/account-label";
import type { DateSelection } from "@/lib/transactions/date-range";
import type { TransactionState } from "@/lib/transactions/types";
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

export const TransactionFilters = ({
    value,
    data,
    onChange,
    busy,
}: {
    value: TransactionFilterState;
    data?: TransactionState;
    onChange: (value: TransactionFilterState) => void;
    busy: boolean;
}): JSX.Element => {
    const [searchReset, setSearchReset] = useState(0);
    const apply = (next: Partial<TransactionFilterState>) =>
        onChange({ ...value, ...next, page: 1 });

    return (
        <div className="flex flex-col gap-3 rounded-t-lg bg-white p-2 sm:p-3 lg:flex-row lg:flex-wrap lg:items-end lg:gap-4">
            <div className="flex min-w-0 flex-1 basis-full flex-col flex-wrap gap-1.5 sm:grid sm:grid-cols-3 sm:grid-rows-2 lg:flex lg:flex-row xl:basis-auto">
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
                    className="row-start-2 w-full lg:row-start-[unset] lg:w-auto"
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
                    className="row-start-2 w-full lg:row-start-[unset] lg:w-auto"
                />

                <TransactionDateFilter
                    value={value}
                    onApply={(range) =>
                        apply({ ...range, preset: range.preset })
                    }
                    className="row-start-2 w-full lg:row-start-[unset] lg:w-auto"
                />
            </div>

            <div className="flex min-h-8 items-center gap-2 text-sm text-muted-foreground lg:flex-wrap lg:justify-between lg:gap-3 lg:border-l lg:border-l-kumo-line lg:pl-4">
                {/* <span role="status">
                    {busy
                        ? "Updating transactions…"
                        : data
                          ? `${data.total.toLocaleString("en-AU")} matching transactions`
                          : "Loading transactions…"}
                </span> */}

                {(value.accounts.length > 0 ||
                    value.categories.length > 0 ||
                    value.search ||
                    value.from ||
                    value.to) && (
                    <Button
                        variant="tertiary"
                        icon={<IconX className="size-4" stroke={2} />}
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
                        className="max-w-[unset] min-w-0 grow bg-white text-base font-semibold data-placeholder:text-muted-foreground lg:w-auto lg:grow-0"
                    >
                        Clear filters
                    </Button>
                )}

                <TransactionExport
                    filters={value}
                    disabled={!data || busy}
                    triggerClassName="min-w-fit"
                />
            </div>
        </div>
    );
};

const TransactionSearch = ({
    initialValue,
    onApply,
}: {
    initialValue: string;
    onApply: (search: string) => void;
}) => {
    const [search, setSearch] = useState(initialValue);

    return (
        <ValidatedForm
            className="col-span-3 row-start-1 flex w-full min-w-full flex-1 items-end gap-2 lg:col-span-[unset] lg:row-start-[unset] lg:w-[unset] lg:min-w-60"
            onSubmit={() => onApply(search.trim())}
        >
            <div className="relative min-w-0 flex-1">
                <Field
                    label="Search transactions"
                    name="search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    maxLength={100}
                    placeholder="Merchant or description…"
                    showLabel={false}
                    className="relative"
                    controlFooter={
                        <div
                            className="absolute top-0.5 right-0.5 z-20 h-8 w-11 border-l border-l-kumo-line ring-0 transition-opacity duration-100 peer-data-[removing=true]/input:border-kumo-line/40!"
                            data-slot="end-children"
                        >
                            <Button
                                type="submit"
                                variant="secondary"
                                aria-label="Search transactions"
                                icon={
                                    <IconSearch className="size-4" stroke={2} />
                                }
                                shape="square"
                                className="group flex h-8 w-11 items-center justify-center rounded-l-none rounded-r-[9px] border-0 bg-transparent p-0 pr-1 shadow-none ring-0 not-disabled:hover:bg-gray-50 not-disabled:hover:text-primary"
                            />
                        </div>
                    }
                />
            </div>
        </ValidatedForm>
    );
};
