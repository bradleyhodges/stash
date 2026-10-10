"use client";

import { currentFlowMonth } from "@repo/database/transactions/cash-flow";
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
                                                "minmax(220px,1.4fr) minmax(120px,180px) minmax(120px,180px) minmax(120px,180px) minmax(140px,200px)",
                                            "--row-h": "3rem",
                                            "--cols-narrow":
                                                "minmax(210px,1fr)",
                                        } as React.CSSProperties
                                    }
                                >
                                    <div className="m-px grid w-full grid-cols-(--cols) flex-row items-center gap-3 px-4 py-2.5 font-semibold text-[#1f293799] text-base xl:gap-6">
                                        <span>Description</span>
                                        <span>Account</span>
                                        <span>Category</span>
                                        <span>Date</span>
                                        <span className="text-right">
                                            Amount
                                        </span>
                                        <span className="sr-only">Review</span>
                                    </div>

                                    <div className="w-full rounded-lg border border-kumo-line bg-white">
                                        {data.transactions.map((row) => {
                                            /** @ts-expect-error - the md5 library is not typed */
                                            const id = md5(
                                                "md5",
                                                `${row.connectionId}:${row.accountId}:${row.id}`,
                                            )?.toString();

                                            return (
                                                <div
                                                    key={id}
                                                    id={`transaction-${id}`}
                                                    className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 border-b border-b-kumo-line/60 px-6 py-2 text-base text-body transition-all last:border-0 target:bg-info-soft hover:bg-primary/5 xl:gap-6"
                                                >
                                                    <div className="space-1.5 flex min-w-0 flex-col">
                                                        <div className="flex max-w-sm items-center gap-3">
                                                            <MerchantLogo
                                                                transaction={
                                                                    row
                                                                }
                                                            />

                                                            <div className="min-w-0">
                                                                <div
                                                                    className="truncate font-medium"
                                                                    title={
                                                                        row.merchant ||
                                                                        row.description
                                                                    }
                                                                >
                                                                    {row.merchant ||
                                                                        row.description ||
                                                                        "Transaction"}
                                                                </div>

                                                                {row.merchant && (
                                                                    <div
                                                                        className="mt-1 truncate text-kumo-subtle text-sm"
                                                                        title={
                                                                            row.description
                                                                        }
                                                                    >
                                                                        {
                                                                            row.description
                                                                        }
                                                                    </div>
                                                                )}

                                                                {row.status !==
                                                                    "posted" && (
                                                                    <Status tone="warning">
                                                                        {
                                                                            row.status
                                                                        }
                                                                    </Status>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <TableCell className="text-kumo-subtle">
                                                        {row.accountName}
                                                    </TableCell>
                                                    <TableCell>
                                                        <div>
                                                            {row.isTransfer
                                                                ? "Transfer"
                                                                : row.category}
                                                        </div>
                                                        <div className="mt-1 text-kumo-subtle text-sm">
                                                            {row.categorisedBy ===
                                                            "you"
                                                                ? "Your category"
                                                                : row.categorisedBy ===
                                                                    "rule"
                                                                  ? "Rule applied"
                                                                  : "Bank category"}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        {dateLabel(
                                                            row.date?.slice(
                                                                0,
                                                                10,
                                                            ),
                                                        )}
                                                    </TableCell>
                                                    <TableCell
                                                        className={`text-right font-medium tabular-nums ${(row.amount ?? 0) > 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}
                                                    >
                                                        {money(
                                                            row.amount,
                                                            row.currency,
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        <ReviewTransaction
                                                            transaction={row}
                                                        />
                                                    </TableCell>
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
function MerchantLogo({ transaction }: { transaction: Transaction }) {
    const [failed, setFailed] = useState(false);
    return (
        <div className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-300/60 bg-white p-1">
            {transaction.merchantId && !failed ? (
                <Image
                    unoptimized
                    src={`/api/merchants/${encodeURIComponent(transaction.merchantId)}/logo`}
                    width={36}
                    height={36}
                    alt=""
                    loading="lazy"
                    className="size-full shrink-0 grow-0 rounded-full bg-white object-cover transition-opacity duration-150 motion-reduce:transition-none"
                    onError={() => setFailed(true)}
                />
            ) : (
                <IconBuildingStore
                    className="size-5 text-kumo-subtle"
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
