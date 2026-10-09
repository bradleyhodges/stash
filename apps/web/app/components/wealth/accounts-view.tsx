"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import {
    IconBuildingBank,
    IconChevronDown,
    IconRefresh,
} from "@tabler/icons-react";
import { Fragment, useState } from "react";
import {
    accountHealth,
    accountTypeLabel,
    filterAccounts,
    groupAccounts,
} from "@/lib/wealth/account-view";
import { useWealth } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import { CollectionFooter } from "./collection-footer";
import { Field, SelectField } from "./form";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    Status,
    TextLink,
    Workspace,
} from "./workspace";

export function AccountsView() {
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [health, setHealth] = useState<"all" | "attention">("all");
    const [type, setType] = useState("");
    const [collapsed, setCollapsed] = useState<string[]>([]);
    const query = useWealth(page);
    const accounts = query.data?.accounts ?? [];
    const groups = groupAccounts(
        filterAccounts(accounts, search, health, type),
    );
    const visible = groups.reduce((sum, [, rows]) => sum + rows.length, 0);
    const attention = accounts.filter(
        (account) => accountHealth(account) !== "recent",
    ).length;
    const allCollapsed =
        groups.length > 0 && groups.every(([name]) => collapsed.includes(name));
    const reset = () => {
        setSearch("");
        setHealth("all");
        setType("");
        setCollapsed([]);
    };
    return (
        <Workspace
            title="Accounts"
            description="Balances, account activity and the latest observations from your bank feeds."
            actions={
                <Button
                    variant="secondary"
                    loading={query.isFetching}
                    icon={<IconRefresh className="size-4" />}
                    onClick={() => void query.refetch()}
                >
                    Refresh balances
                </Button>
            }
        >
            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {query.error && (
                        <Notice>
                            The refresh failed. These are the last loaded
                            balances. Try refreshing again.
                        </Notice>
                    )}
                    <Metrics
                        items={[
                            {
                                label: "Accounts",
                                value: query.data.pagination.accounts.total,
                                detail: "Across your connected bank feeds",
                            },
                            {
                                label: "Institutions on this page",
                                value: groupAccounts(accounts).length,
                                detail: "Expand a group to see its accounts",
                            },
                            {
                                label: "Need attention on this page",
                                value: attention,
                                detail: attention
                                    ? "Older or unavailable balances"
                                    : "All balances were recently observed",
                                help: "A balance needs attention if it is unavailable, marked stale by the feed, or was last observed more than two days ago. Refresh reads the latest saved data; bank synchronisation runs separately.",
                            },
                        ]}
                    />
                    <Section
                        title="Connected accounts"
                        description="Search, filter and expand accounts by institution."
                        help="These are saved bank-feed observations. A recent observation does not guarantee the bank has no newer transactions. Loan and credit balances may be negative, as supplied by the feed."
                    >
                        <div className="grid items-end gap-3 sm:grid-cols-[minmax(180px,1fr)_180px_200px]">
                            <Field
                                label="Search accounts on this page"
                                type="search"
                                placeholder="Account, institution or currency…"
                                value={search}
                                onChange={(event) => {
                                    setSearch(event.target.value);
                                    setCollapsed([]);
                                }}
                            />
                            <SelectField
                                label="Account type"
                                value={type}
                                onChange={(event) => {
                                    setType(event.target.value);
                                    setCollapsed([]);
                                }}
                            >
                                <option value="">All types</option>
                                {[
                                    ...new Set(
                                        accounts.map((account) => account.type),
                                    ),
                                ]
                                    .sort()
                                    .map((value) => (
                                        <option key={value} value={value}>
                                            {accountTypeLabel(value)}
                                        </option>
                                    ))}
                            </SelectField>
                            <SelectField
                                label="Balance status"
                                value={health}
                                onChange={(event) => {
                                    setHealth(
                                        event.target.value as typeof health,
                                    );
                                    setCollapsed([]);
                                }}
                            >
                                <option value="all">All balances</option>
                                <option value="attention">
                                    Needs attention
                                </option>
                            </SelectField>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-kumo-subtle text-xs">
                            <span role="status">
                                {visible} of {accounts.length} accounts on this
                                page
                            </span>
                            <div className="flex gap-2">
                                {(search || type || health !== "all") && (
                                    <Button variant="ghost" onClick={reset}>
                                        Clear filters
                                    </Button>
                                )}
                                {groups.length > 0 && (
                                    <Button
                                        variant="ghost"
                                        onClick={() =>
                                            setCollapsed(
                                                allCollapsed
                                                    ? []
                                                    : groups.map(
                                                          ([name]) => name,
                                                      ),
                                            )
                                        }
                                    >
                                        {allCollapsed
                                            ? "Expand all"
                                            : "Collapse all"}
                                    </Button>
                                )}
                            </div>
                        </div>
                        {groups.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Account</TableHead>
                                        <TableHead>Balance status</TableHead>
                                        <TableHead>Last observed</TableHead>
                                        <TableHead className="text-right">
                                            Balance
                                        </TableHead>
                                        <TableHead>
                                            <span className="sr-only">
                                                Activity
                                            </span>
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {groups.map(([institution, rows]) => (
                                        <Fragment key={institution}>
                                            <TableRow className="bg-kumo-tint/40 hover:bg-kumo-tint/40">
                                                <TableCell
                                                    colSpan={5}
                                                    className="p-0"
                                                >
                                                    <button
                                                        type="button"
                                                        aria-expanded={
                                                            !collapsed.includes(
                                                                institution,
                                                            )
                                                        }
                                                        onClick={() =>
                                                            setCollapsed(
                                                                (current) =>
                                                                    current.includes(
                                                                        institution,
                                                                    )
                                                                        ? current.filter(
                                                                              (
                                                                                  name,
                                                                              ) =>
                                                                                  name !==
                                                                                  institution,
                                                                          )
                                                                        : [
                                                                              ...current,
                                                                              institution,
                                                                          ],
                                                            )
                                                        }
                                                        className="flex w-full items-center gap-3 px-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-primary"
                                                    >
                                                        <IconChevronDown
                                                            className={`size-4 shrink-0 text-kumo-subtle ${collapsed.includes(institution) ? "-rotate-90" : ""}`}
                                                            aria-hidden="true"
                                                        />
                                                        <IconBuildingBank
                                                            className="size-4 text-kumo-subtle"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="font-semibold">
                                                            {institution}
                                                        </span>
                                                        <span className="text-kumo-subtle text-xs">
                                                            {rows.length}{" "}
                                                            {rows.length === 1
                                                                ? "account"
                                                                : "accounts"}
                                                        </span>
                                                    </button>
                                                </TableCell>
                                            </TableRow>
                                            {!collapsed.includes(institution) &&
                                                rows.map((account) => {
                                                    const status =
                                                        accountHealth(account);
                                                    return (
                                                        <TableRow
                                                            key={account.id}
                                                        >
                                                            <TableCell className="pl-10">
                                                                <div className="font-medium">
                                                                    {
                                                                        account.name
                                                                    }
                                                                </div>
                                                                <div className="mt-1 text-kumo-subtle text-xs">
                                                                    {accountTypeLabel(
                                                                        account.type,
                                                                    )}{" "}
                                                                    ·{" "}
                                                                    {
                                                                        account.currency
                                                                    }
                                                                </div>
                                                            </TableCell>
                                                            <TableCell>
                                                                <Status
                                                                    tone={
                                                                        status ===
                                                                        "recent"
                                                                            ? "good"
                                                                            : "warning"
                                                                    }
                                                                >
                                                                    {status ===
                                                                    "recent"
                                                                        ? "Recently observed"
                                                                        : status ===
                                                                            "older"
                                                                          ? "Older data"
                                                                          : "Unavailable"}
                                                                </Status>
                                                            </TableCell>
                                                            <TableCell className="text-kumo-subtle">
                                                                {dateLabel(
                                                                    account.observedAt,
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="text-right font-medium tabular-nums">
                                                                {money(
                                                                    account.balance,
                                                                    account.currency,
                                                                )}
                                                            </TableCell>
                                                            <TableCell className="text-right">
                                                                <TextLink
                                                                    href={`/transactions?account=${encodeURIComponent(account.id)}`}
                                                                >
                                                                    View
                                                                    activity
                                                                </TextLink>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                        </Fragment>
                                    ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <EmptyState
                                title={
                                    accounts.length
                                        ? "No accounts match these filters"
                                        : "No bank accounts yet"
                                }
                                description={
                                    accounts.length
                                        ? "Try another account name or clear the filters. Filters apply to the current page."
                                        : "Your accounts appear here after the first bank-feed synchronisation."
                                }
                                action={
                                    accounts.length ? (
                                        <Button
                                            variant="secondary"
                                            onClick={reset}
                                        >
                                            Clear filters
                                        </Button>
                                    ) : undefined
                                }
                            />
                        )}
                        <CollectionFooter
                            {...query.data.pagination.accounts}
                            onPage={(next) => {
                                setPage(next);
                                reset();
                            }}
                        />
                    </Section>
                    <Notice>
                        Balances are read from your saved bank-feed data.
                        Refreshing this page does not start a new bank sync.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}
