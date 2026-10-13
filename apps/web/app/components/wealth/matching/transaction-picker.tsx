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
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconSearch } from "@tabler/icons-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Transaction } from "@/lib/transactions/types";
import {
    useBillMatchingCommand,
    useBillTransactions,
    useSelectedBillPayments,
} from "@/lib/wealth/bill-matching";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { PaymentChoice } from "./payment-choice";
import { SelectedPayments } from "./selected-payments";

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
        conditions: BillConditions | null,
        identities: TransactionIdentity[],
    ) => void;
}) {
    const [selected, setSelected] = useState<TransactionIdentity[]>([]);
    const [knownRows, setKnownRows] = useState<Transaction[]>([]);
    const [prior, setPrior] = useState<TransactionIdentity[]>([]);
    const [opened, setOpened] = useState(false);
    const [initialKeys, setInitialKeys] = useState("");
    const saved = useSelectedBillPayments(prior, opened);
    const allRows = new Map(
        [...knownRows, ...(saved.data ?? [])].map((row) => [keyFor(row), row]),
    );
    const toggle = (
        identity: TransactionIdentity,
        checked: boolean,
        row?: Transaction,
    ) => {
        const key = billTransactionKey(identity);
        if (row)
            setKnownRows((current) => [
                ...current.filter((item) => keyFor(item) !== key),
                row,
            ]);
        setSelected((current) => {
            if (
                checked &&
                current.length >= 50 &&
                !current.some((item) => billTransactionKey(item) === key)
            )
                return current;
            return checked
                ? [
                      ...current.filter(
                          (item) => billTransactionKey(item) !== key,
                      ),
                      identity,
                  ]
                : current.filter((item) => billTransactionKey(item) !== key);
        });
    };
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
            submitDisabled={
                saved.isPending &&
                selected.some(
                    (identity) => !allRows.has(billTransactionKey(identity)),
                )
            }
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
                setPrior(identities);
                setOpened(true);
                setKnownRows(initial);
                setInitialKeys(
                    identities.map(billTransactionKey).sort().join("|"),
                );
            }}
            onClose={() => setOpened(false)}
            onSubmit={async () => {
                if (!selected.length) {
                    onSelect([], null, []);
                    return;
                }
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
                    [...allRows.values()].filter((row) =>
                        keys.has(keyFor(row)),
                    ),
                    conditions,
                    selected,
                );
            }}
        >
            <PaymentChoices
                currency={currency}
                selected={selected}
                prior={prior}
                onToggle={(row, checked) =>
                    toggle(transactionIdentity(row), checked, row)
                }
                savedChoices={
                    <SelectedPayments
                        identities={prior}
                        rows={allRows}
                        selected={selected}
                        pending={saved.isPending}
                        error={saved.error}
                        onRetry={() => void saved.refetch()}
                        onToggle={toggle}
                    />
                }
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
    prior,
    savedChoices,
}: {
    currency: string;
    selected: TransactionIdentity[];
    onToggle: (row: Transaction, checked: boolean) => void;
    prior: TransactionIdentity[];
    savedChoices: ReactNode;
}) {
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
    const priorKeys = new Set(prior.map(billTransactionKey));
    const rows = [
        ...new Map(
            (query.data?.pages.flatMap((page) => page.transactions) ?? [])
                .filter(
                    (row) =>
                        isBillCharge(row) &&
                        row.currency.toUpperCase() === currency &&
                        !priorKeys.has(keyFor(row)),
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
            {savedChoices}
            {prior.length > 0 && (
                <h3 className="font-medium text-sm">Other payments</h3>
            )}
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
                        <PaymentChoice
                            key={key}
                            row={row}
                            checked={checked}
                            disabled={!checked && selected.length >= 50}
                            onCheckedChange={(value) => onToggle(row, value)}
                        />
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
