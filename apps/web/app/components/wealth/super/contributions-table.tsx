import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactNode } from "react";

import { dateLabel, money } from "@/lib/wealth/format";
import type { SuperContribution, WealthState } from "@/lib/wealth/types";

import { AccountLabel } from "../shared/account-label";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import {
    RecordList,
    RecordListDetails,
    RecordListItem,
    RecordListValue,
} from "../shared/record-list";

const contributionLabels: Record<SuperContribution["type"], string> = {
    employer: "Employer",
    "salary-sacrifice": "Salary sacrifice",
    personal: "Personal",
};

export function ContributionsTable({
    rows,
    pagination,
    onPage,
    header,
    onViewAccounts,
}: {
    rows: WealthState["superContributions"];
    pagination: WealthState["pagination"]["superContributions"];
    onPage: (page: number) => void;
    header: ReactNode;
    onViewAccounts: () => void;
}) {
    return (
        <section className="space-y-4">
            {header}
            {rows.length ? (
                <RecordList
                    label="Contribution history"
                    actions={false}
                    columns="minmax(180px,1.8fr) repeat(4,minmax(100px,1fr))"
                    headings={[
                        "Fund or account",
                        "Type",
                        "Gross amount",
                        "Tax deducted",
                        "Net contribution",
                    ]}
                >
                    {rows.map((item) => (
                        <RecordListItem key={item.id}>
                            <div className="col-span-2 min-w-0 xl:col-auto">
                                <p className="text-sm font-medium wrap-break-word">
                                    <AccountLabel name={item.accountName} />
                                </p>
                                <p className="mt-1 text-xs text-kumo-subtle">
                                    {dateLabel(item.date)} · {item.currency}
                                </p>
                            </div>
                            <RecordListDetails>
                                <RecordListValue label="Type">
                                    {contributionLabels[item.type]}
                                </RecordListValue>
                                <RecordListValue label="Gross amount">
                                    {money(item.amount, item.currency)}
                                </RecordListValue>
                                <RecordListValue label="Tax deducted">
                                    {money(item.tax, item.currency)}
                                </RecordListValue>
                                <RecordListValue
                                    label="Net contribution"
                                    className="font-semibold"
                                >
                                    {money(
                                        item.amount - item.tax,
                                        item.currency,
                                    )}
                                </RecordListValue>
                            </RecordListDetails>
                        </RecordListItem>
                    ))}
                </RecordList>
            ) : (
                <EmptyState
                    title="No contributions recorded yet"
                    description="Choose Record contribution from a super account's actions to add money received by that fund."
                    action={
                        <Button variant="secondary" onClick={onViewAccounts}>
                            View your super accounts
                        </Button>
                    }
                />
            )}
            <CollectionFooter {...pagination} onPage={onPage} />
        </section>
    );
}
