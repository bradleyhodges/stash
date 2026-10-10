"use client";

import {
    selectedAccounts,
    transactionQueryInput,
    transactionQueryParams,
} from "@repo/database/transactions/filters";
import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import { IconBuildingStore, IconHome } from "@tabler/icons-react";
import { md5 } from "js-md5";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { addAlphaToHex } from "@/lib/addAlphaToHex";
import { useTransactions } from "@/lib/transactions/client";
import { datePresets, presetRange } from "@/lib/transactions/date-range";
import { transactionFilters } from "@/lib/transactions/schemas";
import type { Transaction } from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { BankLogo } from "./bank-logo";
import { TransactionInsights } from "./cash-flow-panel";
import { ReviewTransaction } from "./review-transaction";
import {
    type TransactionFilterState,
    TransactionFilters,
} from "./transaction-filters";
import { TransactionPagination } from "./transaction-pagination";
import { TransactionTitle } from "./transaction-title";
import {
    EmptyState,
    LoadState,
    Section,
    Status,
    TextLink,
    Workspace,
} from "./workspace";

export function TransactionsView() {
    const params = useSearchParams();
    const router = useRouter();
    const [filters, setFilters] = useState<TransactionFilterState>(() => {
        const parsed = transactionFilters.safeParse(
            transactionQueryInput(new URLSearchParams(params.toString())),
        );
        const initial = parsed.success
            ? parsed.data
            : transactionFilters.parse({});
        const preset = datePresets.find(
            (preset) => preset.id === params.get("range"),
        )?.id;
        const range =
            params.has("from") ||
            params.has("to") ||
            params.get("range") === "all"
                ? { from: initial.from, to: initial.to }
                : presetRange(preset ?? "30d");
        return {
            ...initial,
            ...range,
            ...(preset ? { preset } : {}),
            account: "",
            accounts: selectedAccounts(initial),
            categories: initial.categories ?? [],
        };
    });
    const applyFilters = (next: TransactionFilterState) => {
        setFilters(next);
        const query = transactionQueryParams(next);
        if (next.preset) query.set("range", next.preset);
        else if (!next.from && !next.to) query.set("range", "all");
        router.replace(`/transactions?${query}`, { scroll: false });
    };
    const query = useTransactions(filters);
    const data = query.data;
    return (
        <Workspace
            refined
            title="Transactions"
            actions={<TextLink href="/rules">Manage rules</TextLink>}
        >
            <Section
                title="Explore your activity"
                help="Search all saved bank-feed history, or narrow it by accounts, categories and dates. Choose dates to see cash-flow charts for that period. Reviewing a category changes how Stash organises it; it does not change the bank record or move money."
            >
                <TransactionFilters
                    value={filters}
                    data={data}
                    onChange={applyFilters}
                    busy={query.isFetching}
                />
            </Section>

            <TransactionInsights
                filters={{
                    from: filters.from,
                    to: filters.to,
                    account: "",
                    accounts: filters.accounts,
                    categories: filters.categories,
                    search: filters.search,
                }}
            />

            <section aria-busy={query.isFetching}>
                {data && query.error && (
                    <LoadState
                        error={query.error}
                        retry={() => void query.refetch()}
                    />
                )}
                {!data ? (
                    <LoadState
                        error={query.error}
                        retry={() => void query.refetch()}
                    />
                ) : (
                    <>
                        {data.transactions.length ? (
                            <>
                                <div
                                    data-slot="table"
                                    className="mt-1 mb-6 w-full rounded-lg border border-kumo-line bg-kumo-tint/50 [--cols:var(--cols-narrow)] md:min-w-(--grid-min-w) md:[--cols:var(--cols-wide)]"
                                    style={
                                        {
                                            "--grid-min-w": "840px",
                                            "--cols-wide":
                                                "90px minmax(220px,100%) minmax(100px,300px) minmax(80px,200px) minmax(80px,120px) minmax(80px,120px) 40px",
                                            "--row-h": "3rem",
                                            "--cols-narrow":
                                                "minmax(210px,1fr)",
                                        } as React.CSSProperties
                                    }
                                >
                                    <div className="m-px grid w-full grid-cols-(--cols) flex-row items-center gap-3 px-4 py-2.5 font-semibold text-[#1f293799] text-base xl:gap-6">
                                        <span>Date</span>
                                        <span>Description</span>
                                        <span>Account</span>
                                        <span>Category</span>
                                        <span>Debit</span>
                                        <span>Credit</span>
                                        <span className="sr-only">Review</span>
                                    </div>

                                    <div className="w-full rounded-lg border border-kumo-line bg-white">
                                        {data.transactions.map((row) => {
                                            const id = md5(
                                                JSON.stringify([
                                                    row.connectionId,
                                                    row.accountId,
                                                    row.id,
                                                ]),
                                            );

                                            const constructDescr = (
                                                string: string,
                                            ) => {
                                                const noPending = string
                                                    .replace(
                                                        /^- pending - /gi,
                                                        "",
                                                    )
                                                    .replace(
                                                        /^- pending /gi,
                                                        "",
                                                    )
                                                    .replace(
                                                        /^pending - /gi,
                                                        "",
                                                    )
                                                    .replace(
                                                        /^-pending- /gi,
                                                        "",
                                                    )
                                                    .replace(/^-pending /gi, "")
                                                    .replace(/^pending- /gi, "")
                                                    .replace(
                                                        /^(pending) /gi,
                                                        "",
                                                    )
                                                    .replace(/^pending /gi, "");
                                                const noLeadingTrailingDashes =
                                                    noPending
                                                        ?.replace(/^- /gi, "")
                                                        .replace(/ -$/gi, "");
                                                const noExtraSpaces =
                                                    noLeadingTrailingDashes?.replace(
                                                        / +/gi,
                                                        " ",
                                                    );
                                                return noExtraSpaces?.trim();
                                            };
                                            const description = constructDescr(
                                                row.description,
                                            );
                                            const isDebit =
                                                (row.amount ?? 0) < 0;
                                            const isZero =
                                                (row.amount ?? 0) === 0;

                                            return (
                                                <div
                                                    key={id}
                                                    id={`transaction-${id}`}
                                                    className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 border-b border-b-kumo-line/60 px-4 py-1 text-base text-body transition-all last:border-0 target:bg-info-soft hover:bg-primary/5 xl:gap-6"
                                                >
                                                    <span className="text-kumo-subtle">
                                                        {row.status !==
                                                        "pending"
                                                            ? dateLabel(
                                                                  row.date?.slice(
                                                                      0,
                                                                      10,
                                                                  ),
                                                              )
                                                            : "—"}
                                                    </span>

                                                    <div className="space-1.5 flex min-w-0 flex-col">
                                                        <div className="flex max-w-sm items-center gap-1.5 transition-all will-change-auto">
                                                            <MerchantLogo
                                                                transaction={
                                                                    row
                                                                }
                                                                containerClassName="scale-70 group-hover:scale-100 transition-all origin-center will-change-transform"
                                                                className="origin-center transition-all"
                                                            />

                                                            <div className="flex min-w-0 flex-col gap-0.5">
                                                                <div className="flex flex-row items-center gap-0.5">
                                                                    <TransactionTitle
                                                                        transaction={
                                                                            row
                                                                        }
                                                                        fallback={
                                                                            description
                                                                        }
                                                                    />

                                                                    {row.status !==
                                                                        "posted" && (
                                                                        <Status tone="warning">
                                                                            {row.status?.replace(
                                                                                /\b\w/g,
                                                                                (
                                                                                    char,
                                                                                ) =>
                                                                                    char.toUpperCase(),
                                                                            )}
                                                                        </Status>
                                                                    )}
                                                                </div>

                                                                {(row.presentation ||
                                                                    row.merchant) && (
                                                                    <span
                                                                        className="h-0! origin-top-left scale-95 truncate text-kumo-subtle text-xs opacity-0 transition-all will-change-transform group-hover:mt-0 group-hover:h-4! group-hover:scale-100 group-hover:opacity-100"
                                                                        title={
                                                                            row.description
                                                                        }
                                                                    >
                                                                        {row.presentation
                                                                            ? row.description
                                                                            : description}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <span className="text-kumo-subtle">
                                                        {row.accountName}
                                                    </span>

                                                    <span>
                                                        <Badge
                                                            className="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                                                            style={{
                                                                backgroundColor:
                                                                    addAlphaToHex(
                                                                        row.categoryColour ??
                                                                            "#eff6ff",
                                                                        0.1,
                                                                    ),
                                                                color:
                                                                    row.categoryColour ??
                                                                    "#eff6ff",
                                                            }}
                                                        >
                                                            {row.isTransfer
                                                                ? "Transfer"
                                                                : row.category}
                                                        </Badge>
                                                    </span>

                                                    <span
                                                        className={cn(
                                                            "font-medium tabular-nums",
                                                            isZero
                                                                ? "text-kumo-subtle/40"
                                                                : isDebit
                                                                  ? "text-red-700 dark:text-red-400"
                                                                  : "",
                                                        )}
                                                    >
                                                        {isDebit &&
                                                            money(
                                                                row.amount,
                                                                row.currency,
                                                            )}
                                                    </span>

                                                    <span
                                                        className={cn(
                                                            "font-medium tabular-nums",
                                                            isZero
                                                                ? "text-kumo-subtle"
                                                                : !isDebit
                                                                  ? "text-emerald-700 dark:text-emerald-400"
                                                                  : "",
                                                        )}
                                                    >
                                                        {!isDebit &&
                                                            money(
                                                                row.amount,
                                                                row.currency,
                                                            )}
                                                    </span>

                                                    <span>
                                                        <ReviewTransaction
                                                            categories={
                                                                data.categories
                                                            }
                                                            transaction={row}
                                                        />
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="flex flex-wrap justify-between gap-3 text-kumo-subtle text-sm">
                                    <span>
                                        {data.total.toLocaleString()}{" "}
                                        transactions
                                    </span>
                                    <span>
                                        Bank feed · last synchronised records
                                    </span>
                                </div>
                            </>
                        ) : (
                            <EmptyState
                                title="No transactions match"
                                description="Try a different account or date range. New bank records appear after your next successful sync."
                            />
                        )}
                        <TransactionPagination
                            page={data.page}
                            total={data.total}
                            limit={data.limit}
                            busy={query.isFetching}
                            onLimit={(limit) =>
                                applyFilters({ ...filters, page: 1, limit })
                            }
                            onPage={(page) =>
                                applyFilters({ ...filters, page })
                            }
                        />
                    </>
                )}
            </section>
        </Workspace>
    );
}

function MerchantLogo({
    transaction,
    className,
    containerClassName,
    iconClassName,
}: {
    transaction: Transaction;
    className?: string;
    containerClassName?: string;
    iconClassName?: string;
}) {
    const [failedSource, setFailedSource] = useState<string | null>(null);
    if (transaction.presentation?.kind === "transfer")
        return (
            <BankLogo
                src={transaction.presentation.logo}
                useDomainIcon
                containerClassName={cn(
                    "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-300/60 bg-white p-1",
                    containerClassName,
                )}
                className={cn(
                    "relative size-full shrink-0 grow-0 rounded-full bg-white object-cover transition-opacity duration-150 motion-reduce:transition-none",
                    className,
                )}
            />
        );
    const src = transaction.presentation
        ? transaction.presentation.logo
        : transaction.merchantId
          ? `/api/merchants/${encodeURIComponent(transaction.merchantId)}/logo`
          : null;
    const Fallback =
        transaction.presentation?.kind === "rental"
            ? IconHome
            : IconBuildingStore;
    return (
        <div
            className={cn(
                "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-300/60 bg-white p-1",
                containerClassName,
            )}
        >
            {src && failedSource !== src ? (
                <Image
                    unoptimized
                    src={src}
                    width={36}
                    height={36}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className={cn(
                        "size-full shrink-0 grow-0 rounded-full bg-white object-cover transition-opacity duration-150 motion-reduce:transition-none",
                        className,
                    )}
                    onError={() => setFailedSource(src)}
                />
            ) : (
                <Fallback
                    className={cn("size-5 text-kumo-subtle", iconClassName)}
                    aria-hidden="true"
                />
            )}
        </div>
    );
}
