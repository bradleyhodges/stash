import { recordHref } from "@repo/database/records/links";
import type { ReactNode } from "react";

import { dateLabel, money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";

import { AccountLabel } from "../shared/account-label";
import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import {
    RecordList,
    RecordListActions,
    RecordListDetails,
    RecordListItem,
    RecordListValue,
} from "../shared/record-list";
import { TextLink } from "../shared/text-link";
import { SuperAccountActions } from "./account-actions";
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
        <section className="space-y-4">
            {header}
            {rows.length ? (
                <RecordList
                    label="Super accounts"
                    columns="minmax(200px,2fr) minmax(150px,1fr) minmax(140px,1fr) 44px"
                    headings={[
                        "Fund or account",
                        "Statement balance",
                        "Balance date",
                    ]}
                >
                    {rows.map((account) => (
                        <RecordListItem key={account.id}>
                            <div className="min-w-0">
                                <TextLink
                                    href={recordHref("super", account.id)}
                                    prefetch={false}
                                    className="wrap-break-word text-foreground"
                                >
                                    <AccountLabel name={account.name} />
                                </TextLink>
                                <p className="mt-1 text-xs text-kumo-subtle">
                                    {account.currency}
                                </p>
                            </div>
                            <RecordListDetails>
                                <RecordListValue
                                    label="Statement balance"
                                    className="font-semibold"
                                >
                                    {money(account.balance, account.currency)}
                                </RecordListValue>
                                <RecordListValue label="Balance date">
                                    {dateLabel(account.balanceDate)}
                                </RecordListValue>
                            </RecordListDetails>
                            <RecordListActions>
                                <SuperAccountActions account={account} />
                            </RecordListActions>
                        </RecordListItem>
                    ))}
                </RecordList>
            ) : (
                <EmptyState
                    title="Add your first super account"
                    description="Start with the balance from your latest fund statement. You can record contributions separately."
                    action={<SuperDialog />}
                />
            )}
            <CollectionFooter {...pagination} onPage={onPage} />
        </section>
    );
}
