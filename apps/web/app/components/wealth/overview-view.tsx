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
import { IconRefresh } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { accountHealth, accountTypeLabel } from "@/lib/wealth/account-view";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import { BalanceBreakdown } from "./balance-breakdown";
import { BankLogo } from "./bank-logo";
import { OverviewCashFlow } from "./cash-flow-panel";
import { EntryDialog, today } from "./form";
import { NetWorthChart } from "./net-worth-chart";
import { ToneBadge } from "./wealth-visuals";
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
    const cache = useQueryClient();
    const data = query.data;
    return (
        <Workspace
            refined
            title="Your money, in view"
            description="A clear picture of what you own, what you owe, and where you’re heading."
            actions={
                <>
                    <Button
                        variant="secondary"
                        className="min-w-28 justify-center"
                        loading={query.isFetching}
                        icon={<IconRefresh className="size-4" />}
                        onClick={() =>
                            void Promise.all([
                                query.refetch(),
                                cache.invalidateQueries({
                                    queryKey: ["transactions", "insights"],
                                }),
                            ])
                        }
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
                        <NetWorthChart
                            snapshots={data.snapshots}
                            partial={data.pagination.snapshots.hasMore}
                        />
                        <BalanceBreakdown
                            summary={data.summary}
                            accounts={data.pagination.accounts.total}
                        />
                    </div>
                    <OverviewCashFlow />
                    <Section
                        title="Accounts at a glance"
                        description={`Latest saved balances · ${Math.min(6, data.accounts.length)} of ${data.pagination.accounts.total} accounts`}
                        className="space-y-0 p-1!"
                        actions={
                            <TextLink href="/accounts">All accounts</TextLink>
                        }
                    >
                        {data.accounts.length ? (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Account</TableHead>
                                        <TableHead>Balance status</TableHead>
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
                                                <TableCell>
                                                    <div className="flex items-center gap-3 py-1">
                                                        <BankLogo
                                                            src={
                                                                account.institutionLogo
                                                            }
                                                        />
                                                        <div>
                                                            <p className="font-medium">
                                                                {account.name}
                                                            </p>
                                                            <p className="mt-1 text-kumo-subtle text-sm">
                                                                {account.institution ??
                                                                    "Institution not supplied"}{" "}
                                                                ·{" "}
                                                                {accountTypeLabel(
                                                                    account.type,
                                                                )}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    <ToneBadge
                                                        tone={
                                                            accountHealth(
                                                                account,
                                                            ) === "recent"
                                                                ? "green"
                                                                : "amber"
                                                        }
                                                    >
                                                        {accountHealth(
                                                            account,
                                                        ) === "recent"
                                                            ? "Recent observation"
                                                            : accountHealth(
                                                                    account,
                                                                ) === "older"
                                                              ? "Older observation"
                                                              : "Unavailable"}
                                                    </ToneBadge>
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
                    <p className="text-kumo-subtle text-sm leading-5">
                        Figures use the latest saved values. A refreshed page
                        reads the cache; bank synchronisation runs separately.
                    </p>
                </>
            )}
        </Workspace>
    );
}
