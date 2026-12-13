"use client";

import {
    isEligibleBillSeed,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import { Button } from "@repo/design-system/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import {
    type BillAccountConditions,
    type BillConditions,
    billTransactionKey,
    MAX_BILL_MATCHING_PAYMENTS,
    type TransactionIdentity,
} from "@repo/shared/budget-matching/types";
import {
    IconArrowDown,
    IconCactus,
    IconEraser,
    IconInfoCircle,
    IconSearch,
    IconTagPlus,
    IconWand,
} from "@tabler/icons-react";
import { AnimatePresence } from "motion/react";
import type { JSX } from "react";
import {
    type ReactNode,
    type RefObject,
    useEffect,
    useRef,
    useState,
} from "react";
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

const selectionLimitMessage = `Choose up to ${MAX_BILL_MATCHING_PAYMENTS} payments. Deselect a payment to continue.`;

/**
 * Retains chosen payments across searches and limits the selection before suggesting
 * matching criteria.
 *
 * @param props - The currency, initial selection, trigger and completion callback.
 */
export const BillTransactionPicker = ({
    currency,
    accountConditions,
    initial = [],
    initialIdentities = [],
    onSelect,
    triggerText,
    triggerClassName,
}: {
    currency: string;
    accountConditions?: BillAccountConditions;
    initial?: Transaction[];
    initialIdentities?: TransactionIdentity[];
    onSelect: (
        rows: Transaction[],
        conditions: BillConditions | null,
        identities: TransactionIdentity[],
    ) => void;
    triggerText?: string;
    triggerClassName?: string;
}): JSX.Element => {
    const [selected, setSelected] = useState<TransactionIdentity[]>([]);
    const [knownRows, setKnownRows] = useState<Transaction[]>([]);
    const [prior, setPrior] = useState<TransactionIdentity[]>([]);
    const [opened, setOpened] = useState(false);
    const [initialKeys, setInitialKeys] = useState("");
    const overLimit = selected.length > MAX_BILL_MATCHING_PAYMENTS;
    // Keep all previous choices visible so the user decides which ones to remove.
    const selectedKeys = new Set(selected.map(billTransactionKey));

    // Bound the lookup of older payment identities to the currently relevant selections
    const lookup = overLimit
        ? []
        : prior.length > MAX_BILL_MATCHING_PAYMENTS
          ? prior.filter((identity) =>
                selectedKeys.has(billTransactionKey(identity)),
            )
          : prior;
    const saved = useSelectedBillPayments(lookup, opened && !overLimit);
    const allRows = new Map(
        [...knownRows, ...(saved.data ?? [])].map((row) => [keyFor(row), row]),
    );

    /**
     * Adds or removes a payment identity and remembers any details already loaded for it.
     *
     * @param identity - The payment identifier to change.
     * @param checked - Whether the payment should be selected.
     * @param row - The loaded payment details, if available.
     */
    const toggle = (
        identity: TransactionIdentity,
        checked: boolean,
        row?: Transaction,
    ): void => {
        const key = billTransactionKey(identity);
        if (row)
            setKnownRows((current) => [
                ...current.filter((item) => keyFor(item) !== key),
                row,
            ]);
        setSelected((current) => {
            if (
                checked &&
                current.length >= MAX_BILL_MATCHING_PAYMENTS &&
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
                <Button
                    variant="tertiary"
                    className={cn(
                        "flex min-h-10 items-center gap-2",
                        triggerClassName,
                    )}
                >
                    <IconWand stroke={2.5} className="size-4" />

                    <span>{triggerText ?? "Choose past payments"}</span>
                </Button>
            }
            submitLabel="Use selected payments"
            successMessage="Payments selected"
            submitDisabled={
                overLimit ||
                (selected.length === 0
                    ? prior.length === 0
                    : selected.some(
                          (identity) =>
                              !allRows.has(billTransactionKey(identity)),
                      ))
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
                if (overLimit) throw new Error(selectionLimitMessage);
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
            {overLimit && (
                <p role="status" className="text-sm text-kumo-subtle">
                    {selectionLimitMessage}
                </p>
            )}

            <PaymentChoices
                paymentConditions={{ ...accountConditions, currency }}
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
                        pending={lookup.length > 0 && saved.isPending}
                        detailsDeferred={overLimit}
                        error={saved.error}
                        onRetry={() => void saved.refetch()}
                        onToggle={toggle}
                    />
                }
                onClearSelection={() => setSelected([])}
            />
        </EntryDialog>
    );
};

/**
 * Searches and paginates compatible payments while retaining the user's choices between
 * results.
 *
 * @param props - The currency, prior choices and selection actions.
 */
const PaymentChoices = ({
    paymentConditions,
    selected,
    onToggle,
    prior,
    savedChoices,
    onClearSelection,
}: {
    paymentConditions: Pick<BillConditions, "currency"> & BillAccountConditions;
    selected: TransactionIdentity[];
    onToggle: (row: Transaction, checked: boolean) => void;
    prior: TransactionIdentity[];
    savedChoices: ReactNode;
    onClearSelection: () => void;
}) => {
    const [search, setSearch] = useState("");
    const [queryText, setQueryText] = useState("");

    // Debounce the query so each keystroke does not start a new request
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

    // Include payments saved on the rule when reconciling the current search results
    const priorKeys = new Set(prior.map(billTransactionKey));
    const rows = [
        ...new Map(
            (query.data?.pages.flatMap((page) => page.transactions) ?? [])
                .filter(
                    (row) =>
                        isEligibleBillSeed(paymentConditions, row) &&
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

            <AnimatePresence mode="popLayout">
                {query.isPending ? (
                    <p
                        className="flex size-full min-h-30 flex-col items-center justify-center gap-2.5 p-5 text-sm font-semibold text-kumo-subtle"
                        role="status"
                    >
                        <Spinner className="size-4 text-kumo-subtle" />
                        Loading transactions…
                    </p>
                ) : (
                    <>
                        {savedChoices}

                        {prior.length > 0 && (
                            <h3 className="flex flex-row items-center gap-2 text-sm! font-semibold text-[#32373d]">
                                <IconTagPlus stroke={2} className="size-4" />

                                <span>Select more payments</span>
                            </h3>
                        )}

                        <PaymentResults
                            query={query}
                            rows={rows}
                            selectedKeys={selectedKeys}
                            selectedCount={selected.length}
                            onToggle={onToggle}
                            viewport={viewport}
                            sentinel={sentinel}
                        />

                        <div className="flex items-center justify-between gap-2 text-xs text-kumo-subtle">
                            {selected.length > 0 ? (
                                <span className="flex flex-row items-center gap-1 text-xs text-kumo-subtle">
                                    <IconInfoCircle
                                        stroke={2}
                                        className="size-4"
                                    />

                                    <span>
                                        Your selections stay selected when you
                                        search or load more payments.
                                    </span>
                                </span>
                            ) : (
                                <span />
                            )}

                            <span role="status" className="tabular-nums">
                                {selected.length} / {MAX_BILL_MATCHING_PAYMENTS}{" "}
                                selected
                            </span>
                        </div>

                        {selected.length > 0 && (
                            <Button
                                variant="secondary"
                                className="flex w-full flex-row items-center justify-center gap-2.5"
                                onClick={onClearSelection}
                            >
                                <IconEraser stroke={2} className="size-4" />
                                Clear selection
                            </Button>
                        )}
                    </>
                )}
            </AnimatePresence>
        </div>
    );
};

const PaymentResults = ({
    query,
    rows,
    selectedKeys,
    selectedCount,
    onToggle,
    viewport,
    sentinel,
}: {
    query: ReturnType<typeof useBillTransactions>;
    rows: Transaction[];
    selectedKeys: Set<string>;
    selectedCount: number;
    onToggle: (row: Transaction, checked: boolean) => void;
    viewport: RefObject<HTMLDivElement | null>;
    sentinel: RefObject<HTMLDivElement | null>;
}) => (
    <div
        ref={viewport}
        className="max-h-80 overflow-y-auto overscroll-contain rounded-lg border border-kumo-line"
        aria-label="Past payments"
        role="region"
        aria-busy={query.isFetching}
    >
        {query.isPending && (
            <p
                className="flex size-full min-h-30 flex-col items-center justify-center gap-2.5 p-5 text-sm font-semibold text-kumo-subtle"
                role="status"
            >
                <Spinner className="size-4 text-kumo-subtle" />
                Loading transactions…
            </p>
        )}

        {!query.isPending && !rows.length && !query.error && (
            <div className="flex size-full flex-col items-center justify-center gap-1 px-4 py-8">
                <IconCactus stroke={2} className="size-8 text-kumo-subtle/60" />

                <p className="text-base font-bold">She's not out there...</p>

                <p className="max-w-xs text-center text-sm text-kumo-subtle">
                    We couldn't find any expenses that match that merchant or
                    description. Try something else maybe?
                </p>
            </div>
        )}

        {rows.map((row) => {
            const key = keyFor(row),
                checked = selectedKeys.has(key);

            return (
                <PaymentChoice
                    key={key}
                    row={row}
                    checked={checked}
                    disabled={
                        !checked && selectedCount >= MAX_BILL_MATCHING_PAYMENTS
                    }
                    onCheckedChange={(value) => onToggle(row, value)}
                />
            );
        })}

        {query.error && (
            <div className="space-y-2 p-4">
                <p role="alert" className="text-sm text-destructive">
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
                    className={cn(
                        "flex w-full flex-row items-center justify-center gap-2.5 font-semibold",
                        query.isFetching ||
                            (query.isFetchingNextPage &&
                                "text-sm text-kumo-subtle"),
                    )}
                >
                    {query.isFetching || query.isFetchingNextPage ? (
                        <>
                            <Spinner className="size-4 text-kumo-subtle" />
                            Loading more…
                        </>
                    ) : (
                        <>
                            <IconArrowDown stroke={2} />
                            Load more payments
                        </>
                    )}
                </Button>
            )}
        </div>
    </div>
);
