"use client";

import {
    isBillCharge,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import {
    type BillConditions,
    billTransactionKey,
    type TransactionIdentity,
} from "@repo/database/budget-matching/types";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconSearch } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Transaction } from "@/lib/transactions/types";
import {
    useBillMatchingCommand,
    useBillTransactions,
} from "@/lib/wealth/bill-matching";
import { money } from "@/lib/wealth/format";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { AccountLabel } from "../shared/account-label";

const keyFor = (row: Transaction) =>
    billTransactionKey(transactionIdentity(row));

export function BillTransactionPicker({
    currency,
    initial = [],
    initialIdentities = [],
    onSelect,
}: {
    currency: string;
    initial?: Transaction[];
    initialIdentities?: TransactionIdentity[];
    onSelect: (
        rows: Transaction[],
        conditions: BillConditions,
        identities: TransactionIdentity[],
    ) => void;
}) {
    const [selected, setSelected] = useState<TransactionIdentity[]>([]);
    const [knownRows, setKnownRows] = useState<Transaction[]>([]);
    const [initialKeys, setInitialKeys] = useState("");
    const suggest = useBillMatchingCommand();
    return (
        <EntryDialog
            title="Choose past payments"
            description="Select payments for the same bill. We'll suggest what they have in common."
            trigger={
                <Button variant="secondary" className="min-h-10">
                    Choose past payments
                </Button>
            }
            submitLabel="Use selected payments"
            successMessage="Payments selected"
            submitDisabled={!selected.length}
            trackFormChanges={false}
            dirty={
                selected.map(billTransactionKey).sort().join("|") !==
                initialKeys
            }
            onOpen={() => {
                const identities = [
                    ...new Map(
                        [
                            ...initialIdentities,
                            ...initial.map(transactionIdentity),
                        ].map((identity) => [
                            billTransactionKey(identity),
                            identity,
                        ]),
                    ).values(),
                ];
                setSelected(identities);
                setKnownRows(initial);
                setInitialKeys(
                    identities.map(billTransactionKey).sort().join("|"),
                );
            }}
            onSubmit={async () => {
                const conditions = await suggest({
                    action: "suggest",
                    transactionIds: selected,
                });
                if (!("currency" in conditions))
                    throw new Error(
                        "Matching conditions could not be suggested. Try again.",
                    );
                const keys = new Set(selected.map(billTransactionKey));
                onSelect(
                    knownRows.filter((row) => keys.has(keyFor(row))),
                    conditions,
                    selected,
                );
            }}
        >
            <PaymentChoices
                currency={currency}
                selected={selected}
                onToggle={(row, checked) => {
                    const key = keyFor(row);
                    setKnownRows((current) => [
                        ...current.filter((item) => keyFor(item) !== key),
                        row,
                    ]);
                    setSelected((current) =>
                        checked
                            ? [
                                  ...current.filter(
                                      (item) =>
                                          billTransactionKey(item) !== key,
                                  ),
                                  transactionIdentity(row),
                              ]
                            : current.filter(
                                  (item) => billTransactionKey(item) !== key,
                              ),
                    );
                }}
            />
            {selected.length > 0 && (
                <Button variant="ghost" onClick={() => setSelected([])}>
                    Clear selection
                </Button>
            )}
        </EntryDialog>
    );
}

function PaymentChoices({
    currency,
    selected,
    onToggle,
}: {
    currency: string;
    selected: TransactionIdentity[];
    onToggle: (row: Transaction, checked: boolean) => void;
}) {
    const id = useId();
    const [search, setSearch] = useState("");
    const [queryText, setQueryText] = useState("");
    useEffect(() => {
        const timer = setTimeout(() => setQueryText(search.trim()), 250);
        return () => clearTimeout(timer);
    }, [search]);
    const query = useBillTransactions(queryText, true);
    const viewport = useRef<HTMLDivElement>(null);
    const sentinel = useRef<HTMLDivElement>(null);
    const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } =
        query;
    useEffect(() => {
        if (
            !sentinel.current ||
            !hasNextPage ||
            isFetching ||
            isFetchNextPageError ||
            typeof IntersectionObserver === "undefined"
        )
            return;
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting))
                    void fetchNextPage();
            },
            { root: viewport.current, rootMargin: "160px" },
        );
        observer.observe(sentinel.current);
        return () => observer.disconnect();
    }, [fetchNextPage, hasNextPage, isFetching, isFetchNextPageError]);
    const rows = [
        ...new Map(
            (query.data?.pages.flatMap((page) => page.transactions) ?? [])
                .filter(
                    (row) =>
                        isBillCharge(row) &&
                        row.currency.toUpperCase() === currency,
                )
                .map((row) => [keyFor(row), row]),
        ).values(),
    ];
    const selectedKeys = new Set(selected.map(billTransactionKey));
    return (
        <div className="space-y-3">
            <Field
                name="paymentSearch"
                label="Search past payments"
                showLabel={false}
                type="search"
                value={search}
                maxLength={100}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search merchant or description…"
                className="h-11 pl-10"
                icon={
                    <IconSearch
                        aria-hidden="true"
                        className="absolute top-3.5 left-3 z-10 size-4 text-kumo-subtle"
                    />
                }
            />
            <div className="flex items-center justify-between gap-2 text-kumo-subtle text-xs">
                <span>{currency} · Booked expenses</span>
                <span role="status" className="tabular-nums">
                    {selected.length} / 50 selected
                </span>
            </div>
            <div
                ref={viewport}
                className="max-h-80 overflow-y-auto overscroll-contain rounded-lg border border-kumo-line"
                aria-label="Past payments"
                role="region"
                aria-busy={query.isFetching}
            >
                {query.isPending && (
                    <p className="p-5 text-kumo-subtle text-sm" role="status">
                        Loading past payments…
                    </p>
                )}
                {!query.isPending && !rows.length && !query.error && (
                    <p className="p-5 text-kumo-subtle text-sm">
                        No booked expenses match this search. Try another
                        merchant or description.
                    </p>
                )}
                {rows.map((row) => {
                    const key = keyFor(row),
                        checked = selectedKeys.has(key);
                    return (
                        <label
                            key={key}
                            htmlFor={`${id}-${key}`}
                            className="flex min-h-16 cursor-pointer items-center gap-3 border-kumo-line/60 border-b px-3 py-3 last:border-b-0 hover:bg-kumo-tint/40"
                        >
                            <Checkbox
                                id={`${id}-${key}`}
                                checked={checked}
                                aria-label={`Select ${row.merchant || row.description} on ${row.date?.slice(0, 10)}`}
                                disabled={!checked && selected.length >= 50}
                                onCheckedChange={(value) =>
                                    onToggle(row, value === true)
                                }
                            />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate font-medium text-sm">
                                    {row.merchant || row.description}
                                </span>
                                <span className="block truncate text-kumo-subtle text-xs">
                                    {row.description}
                                </span>
                                <span className="block text-kumo-subtle text-xs">
                                    {row.date?.slice(0, 10)} ·{" "}
                                    <AccountLabel
                                        name={row.accountName}
                                        logo={row.accountLogo}
                                    />
                                </span>
                            </span>
                            <span className="shrink-0 text-sm tabular-nums">
                                {money(Math.abs(row.amount ?? 0), row.currency)}
                            </span>
                        </label>
                    );
                })}
                {query.error && (
                    <div className="space-y-2 p-4">
                        <p role="alert" className="text-destructive text-sm">
                            {query.error.message}
                        </p>
                        <Button
                            variant="secondary"
                            onClick={() =>
                                void (query.isFetchNextPageError
                                    ? query.fetchNextPage()
                                    : query.refetch())
                            }
                        >
                            Try again
                        </Button>
                    </div>
                )}
                <div ref={sentinel} className="p-2 text-center">
                    {query.hasNextPage && (
                        <Button
                            variant="ghost"
                            disabled={query.isFetching}
                            onClick={() => void query.fetchNextPage()}
                        >
                            {query.isFetchingNextPage
                                ? "Loading…"
                                : "Load more payments"}
                        </Button>
                    )}
                </div>
            </div>
            {selected.length > 0 && (
                <p className="text-kumo-subtle text-xs">
                    Your selections stay selected when you search or load more
                    payments.
                </p>
            )}
        </div>
    );
}
