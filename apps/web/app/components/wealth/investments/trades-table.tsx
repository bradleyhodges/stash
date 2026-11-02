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
import { unitPrice } from "./format";
import { TradeDialog } from "./trade-dialog";

export function TradesTable({
    rows,
    pagination,
    onPage,
    header,
}: {
    rows: WealthState["trades"];
    pagination: WealthState["pagination"]["trades"];
    onPage: (page: number) => void;
    header: ReactNode;
}) {
    return (
        <section className="space-y-4">
            {header}
            {rows.length ? (
                <RecordList
                    label="Trade history"
                    actions={false}
                    columns="minmax(180px,1.8fr) repeat(4,minmax(100px,1fr))"
                    headings={[
                        "Holding",
                        "Trade",
                        "Units",
                        "Unit price",
                        "Fees",
                    ]}
                >
                    {rows.map((trade) => (
                        <RecordListItem key={trade.id}>
                            <div className="col-span-2 min-w-0 xl:col-auto">
                                <p className="text-sm font-medium wrap-break-word">
                                    {trade.holdingName}
                                </p>
                                <p className="mt-1 text-xs text-kumo-subtle">
                                    {dateLabel(trade.date)} · {trade.currency}
                                </p>
                            </div>
                            <RecordListDetails>
                                <RecordListValue label="Trade">
                                    {trade.side === "buy" ? "Buy" : "Sell"}
                                </RecordListValue>
                                <RecordListValue label="Units">
                                    {trade.units.toLocaleString("en-AU", {
                                        maximumFractionDigits: 8,
                                    })}
                                </RecordListValue>
                                <RecordListValue label="Unit price">
                                    {unitPrice(trade.price, trade.currency)}
                                </RecordListValue>
                                <RecordListValue label="Fees">
                                    {money(trade.fees, trade.currency)}
                                </RecordListValue>
                            </RecordListDetails>
                        </RecordListItem>
                    ))}
                </RecordList>
            ) : (
                <EmptyState
                    title="No trades recorded yet"
                    description="Record a completed purchase or sale using your broker’s trade confirmation."
                    action={<TradeDialog />}
                />
            )}
            <CollectionFooter {...pagination} onPage={onPage} />
        </section>
    );
}
