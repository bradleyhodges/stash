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
            <Section
                title="Transaction activity"
                help="Open a transaction to review its category. The list includes transfers, pending items and all currencies."
            >
                {!data ? (
                    <LoadState
                        error={query.error}
                        retry={() => void query.refetch()}
                    />
                ) : (
                    <>
                        <div className="flex flex-wrap justify-between gap-3 text-kumo-subtle text-sm">
                            <span>
                                {data.total.toLocaleString()} transactions
                            </span>
                            <span>Bank feed · last synchronised records</span>
                        </div>
                        {data.transactions.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>
                                            Merchant / description
                                        </TableHead>
                                        <TableHead>Account</TableHead>
                                        <TableHead>Category</TableHead>
                                        <TableHead>Date</TableHead>
                                        <TableHead className="text-right">
                                            Amount
                                        </TableHead>
                                        <TableHead>
                                            <span className="sr-only">
                                                Review
                                            </span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.transactions.map((row) => (
                                        <TableRow
                                            key={`${row.connectionId}:${row.accountId}:${row.id}`}
                                        >
                                            <TableCell>
                                                <div className="flex max-w-sm items-center gap-3">
                                                    <MerchantLogo
                                                        transaction={row}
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
                                                                {row.status}
                                                            </Status>
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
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
                                                    {row.categorisedBy === "you"
                                                        ? "Your category"
                                                        : row.categorisedBy ===
                                                            "rule"
                                                          ? "Rule applied"
                                                          : "Bank category"}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                {dateLabel(
                                                    row.date?.slice(0, 10),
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
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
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
            </Section>
        </Workspace>
    );
}
function MerchantLogo({ transaction }: { transaction: Transaction }) {
    const [failed, setFailed] = useState(false);
    return (
        <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-kumo-tint">
            {transaction.merchantId && !failed ? (
                <Image
                    unoptimized
                    src={`/api/merchants/${encodeURIComponent(transaction.merchantId)}/logo`}
                    width={36}
                    height={36}
                    alt=""
                    loading="lazy"
                    className="size-8 object-contain"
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
