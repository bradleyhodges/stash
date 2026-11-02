import { recordHref } from "@repo/database/records/links";
import type { ReactNode } from "react";

import { dateLabel, money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";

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
import { investmentLabels, unitPrice } from "./format";
import { HoldingActions } from "./holding-actions";
import { TradeDialog } from "./trade-dialog";

export function HoldingsTable({
    rows,
    pagination,
    onPage,
    header,
}: {
    rows: WealthState["holdings"];
    pagination: WealthState["pagination"]["holdings"];
    onPage: (page: number) => void;
    header: ReactNode;
}) {
    return (
        <section className="space-y-4">
            {header}
            {rows.length ? (
                <RecordList
                    label="Portfolio holdings"
                    columns="minmax(180px,1.8fr) minmax(90px,0.8fr) minmax(130px,1fr) minmax(130px,1fr) 44px"
                    headings={[
                        "Holding",
                        "Units",
                        "Recorded price",
                        "Holding value",
                    ]}
                >
                    {rows.map((holding) => (
                        <RecordListItem key={holding.id}>
                            <div className="min-w-0">
                                <TextLink
                                    href={recordHref("holding", holding.id)}
                                    prefetch={false}
                                    className="text-foreground"
                                >
                                    {holding.symbol}
                                </TextLink>
                                <p className="mt-1 text-sm wrap-break-word text-kumo-subtle">
                                    {holding.name}
                                </p>
                                <p className="mt-1 text-xs text-kumo-subtle">
                                    {investmentLabels[holding.type]} ·{" "}
                                    {holding.currency}
                                </p>
                            </div>
                            <RecordListDetails>
                                <RecordListValue label="Units">
                                    {holding.units.toLocaleString("en-AU", {
                                        maximumFractionDigits: 8,
                                    })}
                                </RecordListValue>
                                <RecordListValue label="Recorded price">
                                    {unitPrice(
                                        holding.currentPrice,
                                        holding.currency,
                                    )}
                                    <span className="mt-1 block text-xs text-kumo-subtle">
                                        {dateLabel(holding.priceDate)}
                                        {holding.priceSource === "stash_pro"
                                            ? holding.priceObservedAt
                                                ? " · Stash Pro"
                                                : " · Pro price unavailable; keeping recorded price"
                                            : ""}
                                        {holding.priceFxDate
                                            ? ` · FX ${dateLabel(holding.priceFxDate)}`
                                            : ""}
                                    </span>
                                </RecordListValue>
                                <RecordListValue
                                    label="Holding value"
                                    className="font-semibold"
                                >
                                    {money(
                                        holding.currentPrice * holding.units,
                                        holding.currency,
                                    )}
                                </RecordListValue>
                            </RecordListDetails>
                            <RecordListActions>
                                <HoldingActions holding={holding} />
                            </RecordListActions>
                        </RecordListItem>
                    ))}
                </RecordList>
            ) : (
                <EmptyState
                    title="Record your first investment"
                    description="Add a purchase from your broker statement. Your holdings will follow your recorded trades."
                    action={<TradeDialog />}
                />
            )}
            <CollectionFooter {...pagination} onPage={onPage} />
        </section>
    );
}
