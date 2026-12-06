import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactNode } from "react";

import { dateLabel, money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";

import { CollectionFooter } from "../shared/collection-footer";
import { EmptyState } from "../shared/empty-state";
import {
    RecordList,
    RecordListDetails,
    RecordListItem,
    RecordListValue,
} from "../shared/record-list";

export function DistributionsTable({
    rows,
    pagination,
    onPage,
    header,
    onViewHoldings,
}: {
    rows: WealthState["dividends"];
    pagination: WealthState["pagination"]["dividends"];
    onPage: (page: number) => void;
    header: ReactNode;
    onViewHoldings: () => void;
}) {
    return (
        <section className="space-y-4">
            {header}
            {rows.length ? (
                <RecordList
                    label="Distribution history"
                    actions={false}
                    columns="minmax(180px,1.8fr) repeat(4,minmax(100px,1fr))"
                    headings={[
                        "Holding",
                        "Gross distribution",
                        "Tax withheld",
                        "Franking credits",
                        "Cash received",
                    ]}
                >
                    {rows.map((item) => (
                        <RecordListItem key={item.id}>
                            <div className="col-span-2 min-w-0 xl:col-auto">
                                <p className="text-sm font-medium wrap-break-word">
                                    {item.holdingName}
                                </p>
                                <p className="mt-1 text-xs text-kumo-subtle">
                                    {dateLabel(item.date)} · {item.currency}
                                </p>
                            </div>
                            <RecordListDetails>
                                <RecordListValue label="Gross distribution">
                                    {money(item.amount, item.currency)}
                                </RecordListValue>
                                <RecordListValue label="Tax withheld">
                                    {money(item.withheld, item.currency)}
                                </RecordListValue>
                                <RecordListValue label="Franking credits">
                                    {money(item.franking, item.currency)}
                                </RecordListValue>
                                <RecordListValue
                                    label="Cash received"
                                    className="font-semibold"
                                >
                                    {money(
                                        item.amount - item.withheld,
                                        item.currency,
                                    )}
                                </RecordListValue>
                            </RecordListDetails>
                        </RecordListItem>
                    ))}
                </RecordList>
            ) : (
                <EmptyState
                    title="No distributions recorded yet"
                    description="Choose Record distribution from a holding's actions to add its payment and tax details."
                    action={
                        <Button variant="secondary" onClick={onViewHoldings}>
                            View your holdings
                        </Button>
                    }
                />
            )}
            <CollectionFooter {...pagination} onPage={onPage} />
        </section>
    );
}
