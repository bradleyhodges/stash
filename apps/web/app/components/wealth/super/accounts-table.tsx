import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { ReactNode } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";
import { AccountLabel } from "../shared/account-label";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent } from "../shared/section";
import { ContributionDialog } from "./contribution-dialog";
import { SuperDialog } from "./super-dialog";

export function SuperAccountsTable({
    rows,
    pagination,
    onPage,
    header,
}: {
    rows: WealthState["superAccounts"];
    pagination: WealthState["pagination"]["superAccounts"];
    onPage: (page: number) => void;
    header: ReactNode;
}) {
    return (
        <Section>
            {header}
            <SectionContent>
                {rows.length ? (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Fund or account</TableHead>
                                <TableHead>Balance</TableHead>
                                <TableHead>Balance date</TableHead>
                                <TableHead>
                                    <span className="sr-only">Actions</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((account) => (
                                <TableRow key={account.id}>
                                    <TableCell className="font-medium">
                                        <AccountLabel name={account.name} />
                                    </TableCell>
                                    <TableCell className="font-medium tabular-nums">
                                        {money(
                                            account.balance,
                                            account.currency,
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        {dateLabel(account.balanceDate)}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex justify-end gap-2">
                                            <ContributionDialog
                                                account={account}
                                            />
                                            <SuperDialog account={account} />
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <EmptyState
                        title="Add your super fund"
                        description="Start with a balance from your latest statement. Then record contributions and refresh the balance as new statements arrive."
                        action={<SuperDialog />}
                    />
                )}
                <CollectionFooter {...pagination} onPage={onPage} />
            </SectionContent>
        </Section>
    );
}
