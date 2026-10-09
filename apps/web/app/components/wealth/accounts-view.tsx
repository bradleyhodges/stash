"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/ui/table";
import { IconRefresh } from "@tabler/icons-react";
import { useState } from "react";
import { useWealth } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import { CollectionFooter } from "./collection-footer";
import {
    EmptyState,
    LoadState,
    Notice,
    Section,
    Status,
    TextLink,
    Workspace,
} from "./workspace";

export function AccountsView() {
    const [page, setPage] = useState(1);
    const query = useWealth(page);
    const accounts = query.data?.accounts ?? [];
    const institutions = [
        ...new Set(
            accounts.map((account) => account.institution ?? "Other accounts"),
        ),
    ];
    return (
        <Workspace
            title="Accounts"
            description="Your bank, credit and loan accounts, with balances from the latest bank-feed sync."
            actions={
                <Button
                    variant="secondary"
                    loading={query.isFetching}
                    icon={<IconRefresh className="size-4" />}
                    onClick={() => void query.refetch()}
                >
                    Refresh cached balances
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
                    {accounts.length ? (
                        institutions.map((institution) => (
                            <Section
                                key={institution}
                                title={institution}
                                description={`${accounts.filter((account) => (account.institution ?? "Other accounts") === institution).length} accounts`}
                            >
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Account</TableHead>
                                            <TableHead>Type</TableHead>
                                            <TableHead>Freshness</TableHead>
                                            <TableHead>Last observed</TableHead>
                                            <TableHead className="text-right">
                                                Balance
                                            </TableHead>
                                            <TableHead>
                                                <span className="sr-only">
                                                    Transactions
                                                </span>
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {accounts
                                            .filter(
                                                (account) =>
                                                    (account.institution ??
                                                        "Other accounts") ===
                                                    institution,
                                            )
                                            .map((account) => {
                                                const stale =
                                                    account.freshness ===
                                                        "stale" ||
                                                    account.freshness ===
                                                        "unavailable" ||
                                                    account.balance === null ||
                                                    !account.observedAt ||
                                                    new Date(
                                                        account.observedAt,
                                                    ).valueOf() <
                                                        Date.now() -
                                                            2 * 86_400_000;
                                                return (
                                                    <TableRow key={account.id}>
                                                        <TableCell className="font-medium">
                                                            {account.name}
                                                        </TableCell>
                                                        <TableCell className="text-kumo-subtle">
                                                            {account.type}
                                                        </TableCell>
                                                        <TableCell>
                                                            <Status
                                                                tone={
                                                                    stale
                                                                        ? "warning"
                                                                        : "good"
                                                                }
                                                            >
                                                                {account.balance ===
                                                                    null ||
                                                                account.freshness ===
                                                                    "unavailable"
                                                                    ? "Unavailable"
                                                                    : stale
                                                                      ? "Older data"
                                                                      : "Recently observed"}
                                                            </Status>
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
                                                        <TableCell>
                                                            <TextLink
                                                                href={`/transactions?account=${encodeURIComponent(account.id)}`}
                                                            >
                                                                Transactions
                                                            </TextLink>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                    </TableBody>
                                </Table>
                            </Section>
                        ))
                    ) : (
                        <EmptyState
                            title="No bank accounts have synced yet"
                            description="Configure the Redbark consumer for your Stash user to bring in linked accounts. The portal reads your saved data without querying Redbark on every visit."
                        />
                    )}
                    <CollectionFooter
                        {...query.data.pagination.accounts}
                        onPage={setPage}
                    />
                    <Notice>
                        “Last observed” is when Stash last received the record.
                        It may differ from the institution’s balance date. A
                        missing balance remains unavailable instead of being
                        shown as zero.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}
