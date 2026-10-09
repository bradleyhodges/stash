"use client";

import {
    Area,
    EvilAreaChart,
    Grid,
    Tooltip,
    XAxis,
    YAxis,
} from "@repo/design-system/components/evilcharts/charts/area-chart";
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
    IconArrowUpRight,
    IconBuildingBank,
    IconChartLine,
    IconHome,
    IconRefresh,
} from "@tabler/icons-react";
import Link from "next/link";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import { EntryDialog, today } from "./form";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "./workspace";

export function OverviewView() {
    const query = useWealth();
    const save = useWealthCommand();
    const data = query.data;
    const history =
        data?.snapshots
            .filter((item) => item.currency === "AUD" && !item.incomplete)
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((item) => ({
                date: item.date,
                value: item.assets + item.super - item.liabilities,
            })) ?? [];
    return (
        <Workspace
            title="Your money, in view"
            description="A clear picture of what you own, what you owe, and where you’re heading."
            actions={
                <>
                    <Button
                        variant="secondary"
                        loading={query.isFetching}
                        icon={<IconRefresh className="size-4" />}
                        onClick={() => void query.refetch()}
                    >
                        Refresh
                    </Button>
                    {data && (
                        <EntryDialog
                            title="Record snapshot"
                            description="Save today’s current balances as a point in your net-worth history. A snapshot is a record of values now, not a reconstruction of the past."
                            onSubmit={(_, requestId) =>
                                save({
                                    action: "snapshot.create",
                                    date: today(),
                                    requestId,
                                })
                            }
                        >
                            <p className="text-sm">
                                Recorded on {dateLabel(today())}. Your current
                                net worth is {money(data.summary.netWorth)}.
                            </p>
                        </EntryDialog>
                    )}
                </>
            }
        >
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <Metrics
                        items={[
                            {
                                label: data.summary.incomplete
                                    ? "Known net worth"
                                    : "Net worth",
                                value: money(data.summary.netWorth),
                                detail: "AUD · includes superannuation",
                                help: "Net worth is the latest saved value of your assets plus superannuation, less liabilities. Linked debts are counted once. Foreign currencies are excluded until currency conversion is available.",
                            },
                            {
                                label: "Assets",
                                value: money(data.summary.assets),
                                detail: "Cash, investments and other assets",
                                help: "Includes positive bank balances and the latest recorded values of properties, vehicles, holdings and other assets. Superannuation is shown separately.",
                            },
                            {
                                label: "Liabilities",
                                value: money(data.summary.liabilities),
                                detail: "Linked debts counted once",
                                help: "Includes bank debt and manually tracked loans. Linking an asset to a loan keeps that debt from being counted again as part of the asset.",
                            },
                            {
                                label: "Superannuation",
                                value: money(data.summary.super),
                                detail: "Shown separately from accessible assets",
                                help: "Super is included in net worth but is separated from accessible assets used for near-term spending and early-retirement planning.",
                            },
                        ]}
                    />
                    {(data.summary.incomplete ||
                        data.summary.excludedCurrencies.length > 0) && (
                        <Notice>
                            {data.summary.missingBalances > 0 &&
                                `${data.summary.missingBalances} account balances are unavailable. `}
                            {data.summary.excludedCurrencies.length > 0 &&
                                `Balances in ${data.summary.excludedCurrencies.join(", ")} are excluded from AUD totals. `}
                            Some values may be missing, out of date, or in
                            another currency. Review account balances and
                            valuation dates before relying on these totals.
                        </Notice>
                    )}
                    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
                        <Section
                            title="Net worth over time"
                            description="Recorded snapshots · AUD"
                            help="A snapshot preserves balances on a specific date. The chart connects complete AUD snapshots; it does not invent values for missing months. Record snapshots regularly to build a reliable history."
                            actions={
                                <TextLink href="/history">
                                    View history
                                </TextLink>
                            }
                        >
                            {history.length > 1 ? (
                                <EvilAreaChart
                                    data={history}
                                    config={{
                                        value: {
                                            label: "Net worth",
                                            colors: {
                                                light: ["#114df7"],
                                                dark: ["#5b87ff"],
                                            },
                                        },
                                    }}
                                    className="h-64 w-full"
                                    curveType="linear"
                                >
                                    <Grid />
                                    <XAxis
                                        dataKey="date"
                                        tickFormatter={(value: string) =>
                                            dateLabel(value)
                                        }
                                    />
                                    <YAxis
                                        tickFormatter={(value: number) =>
                                            `$${Math.round(value / 1000)}k`
                                        }
                                    />
                                    <Tooltip />
                                    <Area dataKey="value" variant="gradient" />
                                </EvilAreaChart>
                            ) : (
                                <EmptyState
                                    title={
                                        history.length
                                            ? "Your first snapshot is recorded"
                                            : "Your story starts here"
                                    }
                                    description="Record a snapshot to preserve today’s net worth. Your trend appears once you have at least two recorded dates."
                                />
                            )}
                        </Section>
                        <Section
                            title="Build your picture"
                            description="Everything works together."
                        >
                            <div className="divide-y divide-kumo-line">
                                {[
                                    {
                                        href: "/accounts",
                                        icon: IconBuildingBank,
                                        title: "Bank accounts",
                                        text: `${data.pagination.accounts.total} cached accounts · check balances and freshness`,
                                    },
                                    {
                                        href: "/property",
                                        icon: IconHome,
                                        title: "Assets and property",
                                        text: "Add what you own and link its finance",
                                    },
                                    {
                                        href: "/planning",
                                        icon: IconChartLine,
                                        title: "Plan ahead",
                                        text: "Explore take-home pay, loan payoff and FIRE",
                                    },
                                ].map((item) => (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className="group flex items-start gap-3 py-5 focus-visible:outline-2 focus-visible:outline-primary"
                                    >
                                        <item.icon
                                            className="mt-0.5 size-5 text-kumo-subtle"
                                            aria-hidden="true"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <h3 className="font-medium text-sm group-hover:text-primary">
                                                {item.title}
                                            </h3>
                                            <p className="mt-1 text-kumo-subtle text-xs leading-5">
                                                {item.text}
                                            </p>
                                        </div>
                                        <IconArrowUpRight
                                            className="size-4 text-kumo-subtle"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                ))}
                            </div>
                        </Section>
                    </div>
                    <Section
                        title="Accounts at a glance"
                        description="Read from your synchronised bank-feed cache."
                        actions={
                            <TextLink href="/accounts">All accounts</TextLink>
                        }
                    >
                        {data.accounts.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Account</TableHead>
                                        <TableHead>Institution</TableHead>
                                        <TableHead>Last observed</TableHead>
                                        <TableHead className="text-right">
                                            Balance
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {data.accounts
                                        .slice(0, 6)
                                        .map((account) => (
                                            <TableRow key={account.id}>
                                                <TableCell className="font-medium">
                                                    {account.name}
                                                </TableCell>
                                                <TableCell className="text-kumo-subtle">
                                                    {account.institution ??
                                                        "Not supplied"}
                                                </TableCell>
                                                <TableCell>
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
                                            </TableRow>
                                        ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <EmptyState
                                title="No synced bank accounts yet"
                                description="Once the Redbark synchronisation is configured, your accounts and balances appear here. You can already track assets, liabilities and investments manually."
                            />
                        )}
                    </Section>
                    <p className="text-kumo-subtle text-xs leading-5">
                        Figures use the latest saved values. A refreshed page
                        reads the cache; bank synchronisation runs separately.
                    </p>
                </>
            )}
        </Workspace>
    );
}
