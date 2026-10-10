"use client";

import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Separator } from "@repo/design-system/components/separator";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowRight,
    IconChevronDown,
    IconFilter,
    IconFilter2,
    IconFilterX,
    IconFoldDown,
    IconFoldUp,
    IconRefresh,
} from "@tabler/icons-react";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import Link from "next/link";
import { Fragment, useState } from "react";
import { useUser } from "@/app/context/user/useUser";
import {
    accountHealth,
    accountTypeLabel,
    filterAccounts,
    groupAccounts,
} from "@/lib/wealth/account-view";
import { useWealth } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import { useLinkedRecord } from "@/lib/wealth/use-linked-record";
import { BankLogo } from "./bank-logo";
import { CollectionFooter } from "./collection-footer";
import { Field, ListSelectField } from "./form";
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

dayjs.extend(relativeTime);

export function AccountsView() {
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [health, setHealth] = useState<"all" | "attention" | "">("");
    const [type, setType] = useState("");
    const [collapsed, setCollapsed] = useState<string[]>([]);
    const query = useWealth(page);
    const missingRecord = useLinkedRecord({
        prefix: "account",
        pagination: query.data?.pagination.accounts,
        ready: !query.isFetching && !query.error,
        onPage: setPage,
    });
    const accounts = query.data?.accounts ?? [];
    const groups = groupAccounts(
        filterAccounts(accounts, search, health === "" ? "all" : health, type),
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
    const { user } = useUser();

    console.log(user);

    return (
        <Workspace
            title="Accounts"
            description="The account activity and the latest observations from the bank, brokerage, and crypto accounts you have linked via Redbark and Stripe."
            actions={
                <Button
                    variant="secondary"
                    loading={query.isFetching}
                    icon={<IconRefresh className="size-4" />}
                    onClick={() => void query.refetch()}
                    className="w-[156px] justify-center text-center"
                >
                    {query.isFetching ? "Refreshing..." : "Refresh balances"}
                </Button>
            }
        >
            {missingRecord && (
                <Notice>The linked account is no longer available.</Notice>
            )}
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
                                label: "Banks connected",
                                value: groupAccounts(accounts).length,
                                detail: "Expand a group to see its accounts",
                            },
                            {
                                label: "Need attention",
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
                        help="These are saved bank-feed observations. A recent observation does not guarantee the bank has no newer transactions. Loan and credit balances may be negative, as supplied by the feed."
                        className="space-y-0 p-0!"
                    >
                        <div className="flex flex-row items-end gap-3 border-kumo-line border-b p-2 sm:p-3">
                            <div className="flex flex-1 flex-row gap-3">
                                <Field
                                    label="Search accounts on this page"
                                    type="search"
                                    placeholder="Filter by account, institution or currency…"
                                    value={search}
                                    onChange={(event) => {
                                        setSearch(event.target.value);
                                        setCollapsed([]);
                                    }}
                                    showLabel={false}
                                    icon={
                                        <IconFilter2
                                            stroke={2}
                                            className="absolute top-2.5 left-3 z-5 size-4 opacity-60"
                                        />
                                    }
                                    className="z-10 pl-9"
                                    containerClassName="max-w-96 w-full"
                                />

                                <ListSelectField
                                    label="Account type"
                                    groupLabel="Account type"
                                    defaultValue={type}
                                    onValueChange={(value) => {
                                        setType(value as typeof type);
                                        setCollapsed([]);
                                    }}
                                    showLabel={false}
                                    containerClassName="min-w-36 w-auto"
                                    icon={
                                        <IconFilter
                                            stroke={2}
                                            className="size-4 opacity-60"
                                        />
                                    }
                                    items={[
                                        {
                                            label: "All types",
                                            value: "",
                                        },
                                        ...accounts
                                            .filter(
                                                (account) =>
                                                    account.type !== "",
                                            )
                                            // remove duplicates
                                            .filter(
                                                (account, index, self) =>
                                                    self.findIndex(
                                                        (t) =>
                                                            t.type ===
                                                            account.type,
                                                    ) === index,
                                            )
                                            // sort by label
                                            .sort((a, b) =>
                                                accountTypeLabel(
                                                    a.type,
                                                ).localeCompare(
                                                    accountTypeLabel(b.type),
                                                ),
                                            )
                                            .map((account) => ({
                                                label: accountTypeLabel(
                                                    account.type,
                                                ),
                                                value: account.type,
                                            })),
                                    ]}
                                />

                                <ListSelectField
                                    label="Balance status"
                                    groupLabel="Balance status"
                                    defaultValue={health}
                                    onValueChange={(value: unknown) => {
                                        setHealth(value as typeof health);
                                        setCollapsed([]);
                                    }}
                                    replacePlaceholderValue="all"
                                    showLabel={false}
                                    containerClassName="min-w-36 w-auto"
                                    icon={
                                        <IconFilter
                                            stroke={2}
                                            className="size-4 opacity-60"
                                        />
                                    }
                                    items={[
                                        {
                                            label: "All balances",
                                            value: "",
                                        },
                                        {
                                            label: "Needs attention",
                                            value: "attention",
                                        },
                                    ]}
                                />
                            </div>

                            <div className="flex gap-2">
                                {(search || type || health !== "all") && (
                                    <Button
                                        variant="secondary-destructive"
                                        onClick={reset}
                                    >
                                        <IconFilterX
                                            stroke={2}
                                            className="size-4 opacity-60"
                                        />
                                        <span>Clear filters</span>
                                    </Button>
                                )}
                                {groups.length > 0 && (
                                    <Button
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
                                        {allCollapsed ? (
                                            <>
                                                <IconFoldDown
                                                    stroke={2}
                                                    className="size-4 opacity-60"
                                                />
                                                <span>Expand all</span>
                                            </>
                                        ) : (
                                            <>
                                                <IconFoldUp
                                                    stroke={2}
                                                    className="size-4 opacity-60"
                                                />
                                                <span>Collapse all</span>
                                            </>
                                        )}
                                    </Button>
                                )}
                            </div>
                        </div>

                        {groups.length ? (
                            <div className="p-1">
                                <div className="flex w-full flex-col">
                                    {groups.map(([institution, rows]) => {
                                        const isCollapsed =
                                            collapsed.includes(institution);
                                        const totalAccounts = rows.length;
                                        const totalFresh = rows.filter(
                                            (account) =>
                                                accountHealth(account) ===
                                                "recent",
                                        ).length;
                                        const allFresh =
                                            totalFresh === totalAccounts;
                                        const mostRecentObservedAt =
                                            rows.reduce((max, account) => {
                                                return Math.max(
                                                    max,
                                                    new Date(
                                                        account.observedAt ??
                                                            "",
                                                    ).getTime(),
                                                );
                                            }, 0);

                                        return (
                                            <div
                                                className="w-full last:data-[slot=table]:mb-0"
                                                key={institution}
                                            >
                                                <div
                                                    className="w-full"
                                                    data-slot="trigger"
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
                                                        className="group flex w-full items-center justify-between gap-3 rounded-lg border border-transparent px-3 py-3 text-left transition-all hover:border-primary/10 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <BankLogo
                                                                containerClassName="rounded-full p-1.5 bg-white size-7 border-gray-300/60"
                                                                className="size-5 rounded-full"
                                                                useDomainIcon={
                                                                    true
                                                                }
                                                                src={
                                                                    rows.find(
                                                                        (
                                                                            account,
                                                                        ) =>
                                                                            account.institutionLogo,
                                                                    )
                                                                        ?.institutionLogo
                                                                }
                                                            />

                                                            <span className="font-medium text-base transition-all group-hover:text-primary">
                                                                {institution}
                                                            </span>

                                                            {allFresh ? (
                                                                <Badge className="flex items-center gap-1.5 bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300">
                                                                    <span className="relative flex size-1.5">
                                                                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75"></span>
                                                                        <span className="relative inline-flex size-1.5 rounded-full bg-green-500" />
                                                                    </span>

                                                                    <span className="font-medium text-xs leading-none">
                                                                        Connected
                                                                    </span>
                                                                </Badge>
                                                            ) : (
                                                                <Badge className="flex items-center gap-1.5 bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300">
                                                                    <span className="relative flex size-1.5">
                                                                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75"></span>
                                                                        <span className="relative inline-flex size-1.5 rounded-full bg-orange-500" />
                                                                    </span>

                                                                    <span className="font-medium text-xs leading-none">
                                                                        Out of
                                                                        sync
                                                                    </span>
                                                                </Badge>
                                                            )}
                                                        </div>

                                                        <div className="ml-auto flex items-center justify-end gap-3">
                                                            <span className="font-normal text-base text-kumo-subtle">
                                                                Last updated:{" "}
                                                                {shortRelativeSuffix(
                                                                    dayjs().to(
                                                                        dayjs(
                                                                            mostRecentObservedAt,
                                                                        ),
                                                                    ),
                                                                )}
                                                            </span>

                                                            <IconChevronDown
                                                                className={cn(
                                                                    "size-5 shrink-0 text-kumo-subtle transition-all duration-200 group-hover:text-primary",
                                                                    isCollapsed &&
                                                                        "-rotate-90",
                                                                )}
                                                                aria-hidden="true"
                                                            />
                                                        </div>
                                                    </button>
                                                </div>

                                                {!isCollapsed ? (
                                                    <div
                                                        data-slot="table"
                                                        className="mt-1 mb-6 w-full rounded-lg border border-kumo-line bg-kumo-tint/50 [--cols:var(--cols-narrow)] md:min-w-(--grid-min-w) md:[--cols:var(--cols-wide)]"
                                                        style={
                                                            {
                                                                "--grid-min-w":
                                                                    "840px",
                                                                "--cols-wide":
                                                                    "minmax(220px,1.4fr) minmax(120px,180px) minmax(120px,180px) minmax(120px,180px) minmax(140px,200px)",
                                                                "--row-h":
                                                                    "3rem",
                                                                "--cols-narrow":
                                                                    "minmax(210px,1fr)",
                                                            } as React.CSSProperties
                                                        }
                                                    >
                                                        <div className="m-px grid w-full grid-cols-(--cols) flex-row items-center gap-3 px-4 py-2.5 font-semibold text-[#1f293799] text-base xl:gap-6">
                                                            <span>Account</span>
                                                            <span>Number</span>
                                                            <span>Type</span>
                                                            <span>
                                                                Account status
                                                            </span>
                                                            <span className="text-right">
                                                                Balance
                                                            </span>
                                                        </div>

                                                        <div className="w-full rounded-lg border border-kumo-line bg-white">
                                                            {rows.map(
                                                                (account) => {
                                                                    const status =
                                                                        accountHealth(
                                                                            account,
                                                                        );
                                                                    const href = `/transactions?account=${encodeURIComponent(account.id)}`;

                                                                    return (
                                                                        <Link
                                                                            href={
                                                                                href
                                                                            }
                                                                            key={
                                                                                account.id
                                                                            }
                                                                            id={`account-${account.id}`}
                                                                            className="group grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 border-b border-b-kumo-line/60 px-6 py-2 text-base text-body transition-all last:border-0 target:bg-info-soft hover:bg-primary/5 data-linked-record:bg-info-soft xl:gap-6"
                                                                        >
                                                                            <span className="space-1.5 flex min-w-0 flex-col">
                                                                                <span className="font-medium transition-colors group-hover:text-primary">
                                                                                    {
                                                                                        account.name
                                                                                    }
                                                                                </span>
                                                                                {user?.currency !==
                                                                                    account.currency?.toUpperCase() && (
                                                                                    <span className="text-gray-600/60 md:block">
                                                                                        (
                                                                                        {
                                                                                            account.currency
                                                                                        }
                                                                                        )
                                                                                    </span>
                                                                                )}
                                                                            </span>

                                                                            <span className="hidden font-mono text-gray-600/60 transition-colors group-hover:text-gray-800 md:block">
                                                                                ••••{" "}
                                                                                {account.number?.replaceAll(
                                                                                    /x/g,
                                                                                    "",
                                                                                )}
                                                                            </span>

                                                                            <span className="hidden text-gray-600/60 transition-colors group-hover:text-gray-800 md:block">
                                                                                {accountTypeLabel(
                                                                                    account.type,
                                                                                )}
                                                                            </span>

                                                                            <span className="hidden md:block">
                                                                                <Status
                                                                                    tone={
                                                                                        status ===
                                                                                        "recent"
                                                                                            ? "good"
                                                                                            : "warning"
                                                                                    }
                                                                                    className="-ml-1"
                                                                                >
                                                                                    {status ===
                                                                                    "recent"
                                                                                        ? "Available"
                                                                                        : status ===
                                                                                            "older"
                                                                                          ? "Stale"
                                                                                          : "Unavailable"}
                                                                                </Status>
                                                                            </span>

                                                                            <span className="flex flex-row items-center justify-end text-right font-medium tabular-nums transition-colors group-hover:text-primary">
                                                                                <span className="transition-all">
                                                                                    {money(
                                                                                        account.balance,
                                                                                        account.currency,
                                                                                    )}
                                                                                </span>

                                                                                <div className="-mr-4 size-4 opacity-0 transition-all group-hover:mr-0 group-hover:ml-1 group-hover:translate-x-1 group-hover:opacity-100">
                                                                                    <IconArrowRight
                                                                                        className="size-4 shrink-0 text-primary opacity-40"
                                                                                        stroke={
                                                                                            3
                                                                                        }
                                                                                        aria-hidden="true"
                                                                                    />
                                                                                </div>
                                                                            </span>
                                                                        </Link>
                                                                    );
                                                                },
                                                            )}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <Separator className="my-1 w-full opacity-50" />
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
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
                            visible={visible}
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

const shortRelativeSuffix = (string: string) => {
    return string
        .replace(/ seconds?/, "s")
        .replace(/ minutes?/, "m")
        .replace(/ hours?/, "h")
        .replace(/ days?/, "d")
        .replace(/ weeks?/, "w")
        .replace(/ months?/, "mo")
        .replace(/ years?/, "y")
        .replace(/ second?/, "s")
        .replace(/ minute?/, "m")
        .replace(/ hour?/, "h")
        .replace(/ day?/, "d")
        .replace(/ week?/, "w")
        .replace(/ month?/, "mo")
        .replace(/ year?/, "y");
};
