"use client";

import { currentFlowMonth } from "@repo/database/transactions/cash-flow";
import { Badge } from "@repo/design-system/components/badge";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { cn } from "@repo/design-system/lib/utils";
import { IconBuildingStore, IconPencil } from "@tabler/icons-react";
import md5 from "js-md5";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import {
    useTransactionCommand,
    useTransactions,
} from "@/lib/transactions/client";
import type { Transaction } from "@/lib/transactions/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { TransactionInsights } from "./cash-flow-panel";
import { CollectionFooter } from "./collection-footer";
import { EntryDialog, Field, FormGrid, fieldText, SelectField } from "./form";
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
    const [filters, setFilters] = useState({
        page: 1,
        search: "",
        account: params.get("account") ?? "",
        from: params.get("from") ?? currentFlowMonth().from,
        to: params.get("to") ?? currentFlowMonth().to,
    });
    // Options arrive after the query; controlled selection preserves account deep links.
    const [account, setAccount] = useState(filters.account);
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
                help="Filters apply to the charts and transaction list. Transactions are read from the saved bank-feed data. Reviewing a category changes how Stash organises it; it does not change the bank record or move money."
            >
                <form
                    className="grid grid-cols-2 items-end gap-3 xl:grid-cols-[minmax(180px,2fr)_minmax(170px,1.5fr)_minmax(160px,1fr)_minmax(160px,1fr)_auto] [&>div:nth-child(-n+2)]:col-span-2 sm:[&>div:nth-child(-n+2)]:col-span-1"
                    onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        setFilters({
                            page: 1,
                            search: fieldText(form, "search"),
                            account: fieldText(form, "account"),
                            from: fieldText(form, "from"),
                            to: fieldText(form, "to"),
                        });
                    }}
                >
                    <Field
                        label="Search description"
                        name="search"
                        type="search"
                        maxLength={100}
                        placeholder="Search your transactions"
                    />
                    <SelectField
                        label="Account"
                        name="account"
                        value={account}
                        onValueChange={(value) => setAccount(value)}
                    >
                        <option value="">All accounts</option>
                        {data?.accounts.map((account) => (
                            <option key={account.id} value={account.id}>
                                {account.name}
                            </option>
                        ))}
                    </SelectField>
                    <Field
                        label="From"
                        name="from"
                        type="date"
                        defaultValue={filters.from}
                    />
                    <Field
                        label="To"
                        name="to"
                        type="date"
                        defaultValue={filters.to}
                    />
                    <Button
                        type="submit"
                        variant="secondary"
                        className="col-span-2 xl:col-span-1"
                    >
                        Apply
                    </Button>
                </form>
            </Section>

            <TransactionInsights
                filters={{
                    from: filters.from,
                    to: filters.to,
                    account: filters.account,
                    search: filters.search,
                }}
            />

            <section>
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
                                                "120px minmax(220px,100%) minmax(120px,300px) minmax(120px,200px) minmax(80px,120px) minmax(80px,120px) 60px",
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
                                            /** @ts-expect-error - the md5 library is not typed */
                                            const id = md5(
                                                "md5",
                                                `${row.connectionId}:${row.accountId}:${row.id}`,
                                            )?.toString();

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
                                                    className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 border-b border-b-kumo-line/60 px-4 py-0.5 text-base text-body transition-all last:border-0 target:bg-info-soft hover:bg-primary/5 xl:gap-6"
                                                >
                                                    <span>
                                                        {row.status !==
                                                        "pending" ? (
                                                            dateLabel(
                                                                row.date?.slice(
                                                                    0,
                                                                    10,
                                                                ),
                                                            )
                                                        ) : (
                                                            <span className="text-kumo-subtle text-sm">
                                                                —
                                                            </span>
                                                        )}
                                                    </span>

                                                    <div className="space-1.5 flex min-w-0 flex-col">
                                                        <div className="flex max-w-sm items-center gap-3 transition-all group-hover:gap-2">
                                                            <MerchantLogo
                                                                transaction={
                                                                    row
                                                                }
                                                                containerClassName="size-6 group-hover:size-9 transition-all p-0.5 group-hover:p-1 origin-center group-hover:-ml-[8px] will-change-transform"
                                                                className="origin-center transition-all"
                                                                iconClassName="size-3 group-hover:size-5 transition-all"
                                                            />

                                                            <div className="flex min-w-0 flex-col gap-0.5">
                                                                <div className="flex flex-row items-center gap-1">
                                                                    <span
                                                                        className="truncate font-medium"
                                                                        title={
                                                                            row.merchant ||
                                                                            description
                                                                        }
                                                                    >
                                                                        {row.merchant ||
                                                                            description ||
                                                                            "Transaction"}
                                                                    </span>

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

                                                                {row.merchant && (
                                                                    <span
                                                                        className="h-0! origin-top-left scale-95 truncate text-kumo-subtle text-sm opacity-0 transition-all group-hover:mt-0 group-hover:h-4! group-hover:scale-100 group-hover:opacity-100"
                                                                        title={
                                                                            row.description
                                                                        }
                                                                    >
                                                                        {
                                                                            description
                                                                        }
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <span className="text-kumo-subtle">
                                                        {row.accountName}
                                                    </span>

                                                    <span>
                                                        <Badge className="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                                                            {row.isTransfer
                                                                ? "Transfer"
                                                                : row.category}
                                                        </Badge>
                                                    </span>

                                                    <span
                                                        className={cn(
                                                            "font-medium tabular-nums",
                                                            isZero
                                                                ? "text-kumo-subtle"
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
                        <CollectionFooter
                            page={data.page}
                            total={data.total}
                            hasMore={data.page * data.limit < data.total}
                            onPage={(page) =>
                                setFilters((current) => ({ ...current, page }))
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
    const [failed, setFailed] = useState(false);
    return (
        <div
            className={cn(
                "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-300/60 bg-white p-1",
                containerClassName,
            )}
        >
            {transaction.merchantId && !failed ? (
                <Image
                    unoptimized
                    src={`/api/merchants/${encodeURIComponent(transaction.merchantId)}/logo`}
                    width={36}
                    height={36}
                    alt=""
                    loading="lazy"
                    className={cn(
                        "size-full shrink-0 grow-0 rounded-full bg-white object-cover transition-opacity duration-150 motion-reduce:transition-none",
                        className,
                    )}
                    onError={() => setFailed(true)}
                />
            ) : (
                <IconBuildingStore
                    className={cn("size-5 text-kumo-subtle", iconClassName)}
                    aria-hidden="true"
                />
            )}
        </div>
    );
}
function ReviewTransaction({ transaction: row }: { transaction: Transaction }) {
    const checkboxId = useId();
    const save = useTransactionCommand();
    return (
        <EntryDialog
            title="Review transaction"
            description={`${row.merchant || row.description} · ${money(row.amount, row.currency)}`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Review ${row.merchant || row.description}`}
                    icon={<IconPencil className="size-4" />}
                />
            }
            onSubmit={(form) =>
                save({
                    action: "annotate",
                    connectionId: row.connectionId,
                    accountId: row.accountId,
                    transactionId: row.id,
                    category: fieldText(form, "category"),
                    note: fieldText(form, "note"),
                    isTransfer: form.get("transfer") === "on",
                })
            }
        >
            <FormGrid>
                <Field
                    label="Category"
                    name="category"
                    defaultValue={row.category}
                    maxLength={100}
                    required
                />
                <Field
                    label="Note"
                    name="note"
                    defaultValue={row.note}
                    maxLength={1000}
                />
            </FormGrid>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="transfer"
                    defaultChecked={row.isTransfer}
                    className="size-4"
                />
                This is a transfer between my accounts
            </label>
            <p className="text-kumo-subtle text-sm">
                Your changes are kept separately from the bank record and take
                priority over rules.
            </p>
            <TextLink href="/rules">
                Create a rule for similar payments
            </TextLink>
        </EntryDialog>
    );
}
