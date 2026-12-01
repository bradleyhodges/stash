import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { ReactNode } from "react";

import { accountHealth, accountTypeLabel } from "@/lib/wealth/account-view";
import { dateLabel, money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";

import { BankLogo } from "../shared/bank-logo";
import { EmptyState } from "../shared/empty-state";
import {
    Section,
    SectionContent,
    SectionDescription,
    SectionHeader,
} from "../shared/section";
import { ToneBadge } from "../shared/visuals";

export function AccountsGlance({
    accounts,
    total,
    title,
    actions,
}: {
    accounts: WealthState["accounts"];
    total: number;
    title: ReactNode;
    actions: ReactNode;
}) {
    return (
        <Section>
            <SectionHeader>
                <div>
                    {title}
                    <SectionDescription>
                        Latest saved balances · {Math.min(6, accounts.length)}{" "}
                        of {total} accounts
                    </SectionDescription>
                </div>
                {actions}
            </SectionHeader>
            <SectionContent className="space-y-0 p-1!">
                {accounts.length ? (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Account</TableHead>
                                <TableHead className="hidden md:table-cell">
                                    Balance status
                                </TableHead>
                                <TableHead className="hidden md:table-cell">
                                    Last observed
                                </TableHead>
                                <TableHead className="text-right">
                                    Balance
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {accounts.slice(0, 6).map((account) => {
                                const health = accountHealth(account);

                                return (
                                    <TableRow key={account.id}>
                                        <TableCell>
                                            <div className="flex items-center gap-3 py-1">
                                                <BankLogo
                                                    privateLookupOnly
                                                    src={
                                                        account.institutionLogo
                                                    }
                                                />
                                                <div>
                                                    <p className="font-medium">
                                                        {account.name}
                                                    </p>
                                                    <p className="mt-1 text-sm text-kumo-subtle">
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
                                        <TableCell className="hidden md:table-cell">
                                            <ToneBadge
                                                tone={
                                                    health === "recent"
                                                        ? "green"
                                                        : "amber"
                                                }
                                            >
                                                {health === "recent"
                                                    ? "Recent observation"
                                                    : health === "older"
                                                      ? "Older observation"
                                                      : "Unavailable"}
                                            </ToneBadge>
                                        </TableCell>
                                        <TableCell className="hidden md:table-cell">
                                            {dateLabel(account.observedAt)}
                                        </TableCell>
                                        <TableCell className="text-right font-medium tabular-nums">
                                            {money(
                                                account.balance,
                                                account.currency,
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                ) : (
                    <EmptyState
                        title="No synced bank accounts yet"
                        description="Once the Redbark synchronisation is configured, your accounts and balances appear here. You can already track assets, liabilities and investments manually."
                    />
                )}
            </SectionContent>
        </Section>
    );
}
