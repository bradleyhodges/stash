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
import { Tabs } from "@repo/design-system/components/tabs";
import { IconCash, IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import type { Holding, InvestmentKind } from "@/lib/wealth/types";
import { CollectionFooter } from "./collection-footer";
import { CurrencyField } from "./common-fields";
import {
    EntryDialog,
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    MoneyField,
    NumberField,
    SelectField,
    today,
} from "./form";
import { ViewTabsList, ViewTabsPanel } from "./view-tabs";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    Workspace,
} from "./workspace";

export function InvestmentsView() {
    const [page, setPage] = useState(1);
    const [view, setView] = useState<"holdings" | "trades" | "dividends">(
        "holdings",
    );
    const query = useWealth(page);
    const data = query.data;
    return (
        <Workspace refined title="Investments" actions={<TradeDialog />}>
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
                                label: "Portfolio value on this page",
                                value: money(
                                    data.holdings
                                        .filter(
                                            (item) => item.currency === "AUD",
                                        )
                                        .reduce(
                                            (sum, item) =>
                                                sum +
                                                item.units * item.currentPrice,
                                            0,
                                        ),
                                ),
                                detail: "AUD · using recorded prices",
                            },
                            {
                                label: "Holdings",
                                value: data.pagination.holdings.total,
                            },
                            {
                                label: "Trade records",
                                value: data.pagination.trades.total,
                            },
                            {
                                label: "Distribution records",
                                value: data.pagination.dividends.total,
                            },
                        ]}
                    />
                    <Tabs
                        value={view}
                        onValueChange={(value) => setView(value as typeof view)}
                        className="min-w-0 gap-5"
                    >
                        <ViewTabsList
                            label="Investment records"
                            items={[
                                { value: "holdings", label: "Holdings" },
                                { value: "trades", label: "Trades" },
                                {
                                    value: "dividends",
                                    label: "Dividends & distributions",
                                },
                            ]}
                        />
                        <ViewTabsPanel value="holdings">
                            <Section
                                title="Your portfolio"
                                help="Price dates make older valuations visible. Trades record activity; a valuation updates the current price."
                            >
                                {data.holdings.length ? (
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Holding</TableHead>
                                                <TableHead>Units</TableHead>
                                                <TableHead>
                                                    Recorded price
                                                </TableHead>
                                                <TableHead>
                                                    Market value
                                                </TableHead>
                                                <TableHead>
                                                    Price date
                                                </TableHead>
                                                <TableHead>
                                                    <span className="sr-only">
                                                        Actions
                                                    </span>
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {data.holdings.map((holding) => (
                                                <TableRow key={holding.id}>
                                                    <TableCell>
                                                        <div className="font-medium">
                                                            {holding.symbol}
                                                        </div>
                                                        <p className="mt-1 text-kumo-subtle text-sm">
                                                            {holding.name} ·{" "}
                                                            {holding.type}
                                                        </p>
                                                    </TableCell>
                                                    <TableCell className="tabular-nums">
                                                        {holding.units.toLocaleString(
                                                            "en-AU",
                                                            {
                                                                maximumFractionDigits: 8,
                                                            },
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="tabular-nums">
                                                        {money(
                                                            holding.currentPrice,
                                                            holding.currency,
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="font-medium tabular-nums">
                                                        {money(
                                                            holding.currentPrice *
                                                                holding.units,
                                                            holding.currency,
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        {dateLabel(
                                                            holding.priceDate,
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="flex justify-end gap-1">
                                                            <TradeDialog
                                                                holding={
                                                                    holding
                                                                }
                                                            />
                                                            <PriceDialog
                                                                holding={
                                                                    holding
                                                                }
                                                            />
                                                            <DividendDialog
                                                                holding={
                                                                    holding
                                                                }
                                                            />
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                ) : (
                                    <EmptyState
                                        title="Start with your first trade"
                                        description="Record purchases and sales, including brokerage. Fractional units are supported, and holdings are calculated from your trade history."
                                        action={<TradeDialog />}
                                    />
                                )}
                                <CollectionFooter
                                    {...data.pagination.holdings}
                                    onPage={setPage}
                                />
                            </Section>
                        </ViewTabsPanel>
                        <ViewTabsPanel value="trades">
                            <Section title="Trade history">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Date</TableHead>
                                            <TableHead>Holding</TableHead>
                                            <TableHead>Side</TableHead>
                                            <TableHead>Units</TableHead>
                                            <TableHead>Price</TableHead>
                                            <TableHead>Fees</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {data.trades.map((trade) => {
                                            return (
                                                <TableRow key={trade.id}>
                                                    <TableCell>
                                                        {dateLabel(trade.date)}
                                                    </TableCell>
                                                    <TableCell>
                                                        {trade.holdingName}
                                                    </TableCell>
                                                    <TableCell>
                                                        {trade.side === "buy"
                                                            ? "Buy"
                                                            : "Sell"}
                                                    </TableCell>
                                                    <TableCell>
                                                        {trade.units.toLocaleString(
                                                            "en-AU",
                                                            {
                                                                maximumFractionDigits: 8,
                                                            },
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        {money(
                                                            trade.price,
                                                            trade.currency,
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        {money(
                                                            trade.fees,
                                                            trade.currency,
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                                {!data.trades.length && (
                                    <p className="py-6 text-kumo-subtle text-sm">
                                        No trades recorded.
                                    </p>
                                )}
                                <CollectionFooter
                                    {...data.pagination.trades}
                                    onPage={setPage}
                                />
                            </Section>
                        </ViewTabsPanel>
                        <ViewTabsPanel value="dividends">
                            <Section
                                title="Dividends and distributions"
                                help="Cash received, withholding and franking credits remain separate."
                            >
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Payment date</TableHead>
                                            <TableHead>Holding</TableHead>
                                            <TableHead>
                                                Gross distribution
                                            </TableHead>
                                            <TableHead>Withheld</TableHead>
                                            <TableHead>
                                                Franking credits
                                            </TableHead>
                                            <TableHead>Cash received</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {data.dividends.map((item) => {
                                            const amount = (value: number) =>
                                                money(value, item.currency);
                                            return (
                                                <TableRow key={item.id}>
                                                    <TableCell>
                                                        {dateLabel(item.date)}
                                                    </TableCell>
                                                    <TableCell>
                                                        {item.holdingName}
                                                    </TableCell>
                                                    <TableCell>
                                                        {amount(item.amount)}
                                                    </TableCell>
                                                    <TableCell>
                                                        {amount(item.withheld)}
                                                    </TableCell>
                                                    <TableCell>
                                                        {amount(item.franking)}
                                                    </TableCell>
                                                    <TableCell>
                                                        {amount(
                                                            item.amount -
                                                                item.withheld,
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                                {!data.dividends.length && (
                                    <p className="py-6 text-kumo-subtle text-sm">
                                        Record a distribution from the actions
                                        beside a holding.
                                    </p>
                                )}
                                <CollectionFooter
                                    {...data.pagination.dividends}
                                    onPage={setPage}
                                />
                            </Section>
                        </ViewTabsPanel>
                    </Tabs>
                    <Notice>
                        Prices are manually recorded, not a live market feed.
                        For dividend reinvestment, record the distribution and
                        its associated purchase as separate entries. No trades
                        are placed through Stash.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}

function TradeDialog({ holding }: { holding?: Holding }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Record trade"
            description="Record an executed trade from your broker statement. Include fees in the trade currency."
            trigger={
                holding ? (
                    <Button variant="secondary" size="sm">
                        Trade
                    </Button>
                ) : undefined
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "investment.trade",
                    ...(holding ? { holdingId: holding.id } : {}),
                    symbol:
                        holding?.symbol ??
                        fieldText(form, "symbol").toUpperCase(),
                    name: holding?.name ?? fieldText(form, "name"),
                    type:
                        holding?.type ??
                        (fieldText(form, "type") as InvestmentKind),
                    currency: holding?.currency ?? fieldText(form, "currency"),
                    side: fieldText(form, "side") as "buy" | "sell",
                    units: fieldNumber(form, "units"),
                    price: fieldNumber(form, "price"),
                    fees: fieldNumber(form, "fees"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            {holding ? (
                <p className="font-medium text-sm">
                    {holding.symbol} · {holding.name} · {holding.currency}
                </p>
            ) : (
                <>
                    <FormGrid>
                        <Field
                            name="symbol"
                            label="Exchange and symbol"
                            placeholder="e.g. ASX:VAS"
                            maxLength={32}
                            required
                        />
                        <SelectField name="type" label="Holding type">
                            <option value="etf">ETF</option>
                            <option value="share">Share</option>
                            <option value="managed-fund">Managed fund</option>
                            <option value="crypto">Cryptocurrency</option>
                            <option value="other">Other</option>
                        </SelectField>
                    </FormGrid>
                    <FormGrid>
                        <Field
                            name="name"
                            label="Holding name"
                            maxLength={160}
                            required
                        />
                        <CurrencyField />
                    </FormGrid>
                </>
            )}
            <FormGrid>
                <SelectField name="side" label="Trade type">
                    <option value="buy">Buy</option>
                    {holding && <option value="sell">Sell</option>}
                </SelectField>
                <Field
                    name="date"
                    label="Trade date"
                    type="date"
                    defaultValue={today()}
                    max={today()}
                    required
                />
            </FormGrid>
            <div className="grid gap-4 sm:grid-cols-3">
                <NumberField
                    name="units"
                    label="Units"
                    decimals={8}
                    min="0.00000001"
                    max="1000000000"
                    inputMode="decimal"
                    required
                />
                <NumberField
                    name="price"
                    label="Price per unit"
                    decimals={8}
                    min="0.00000001"
                    inputMode="decimal"
                    required
                />
                <MoneyField
                    currency={holding?.currency}
                    name="fees"
                    label="Brokerage and fees"
                    defaultValue={0}
                />
            </div>
        </EntryDialog>
    );
}

function PriceDialog({ holding }: { holding: Holding }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Update holding price"
            description={`Record a price for ${holding.symbol} in ${holding.currency}.`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Update price for ${holding.symbol}`}
                    icon={<IconPencil className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "investment.price",
                    id: holding.id,
                    price: fieldNumber(form, "price"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <FormGrid>
                <NumberField
                    name="price"
                    label="Price per unit"
                    min="0"
                    decimals={8}
                    defaultValue={holding.currentPrice}
                    required
                />
                <Field
                    name="date"
                    label="Price date"
                    type="date"
                    defaultValue={today()}
                    max={today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
}

function DividendDialog({ holding }: { holding: Holding }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title="Record distribution"
            description={`${holding.symbol} · use the gross cash distribution before withholding, excluding franking credits.`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Record distribution for ${holding.symbol}`}
                    icon={<IconCash className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "investment.dividend",
                    holdingId: holding.id,
                    amount: fieldNumber(form, "amount"),
                    franking: fieldNumber(form, "franking"),
                    withheld: fieldNumber(form, "withheld"),
                    date: fieldText(form, "date"),
                    requestId,
                })
            }
        >
            <FormGrid>
                <MoneyField
                    currency={holding?.currency}
                    name="amount"
                    label="Gross distribution"
                    min="0.01"
                />
                <MoneyField
                    currency={holding?.currency}
                    name="withheld"
                    label="Tax withheld"
                    defaultValue={0}
                />
            </FormGrid>
            <FormGrid>
                <MoneyField
                    currency={holding?.currency}
                    name="franking"
                    label="Franking credits"
                    defaultValue={0}
                />
                <Field
                    name="date"
                    label="Payment date"
                    type="date"
                    defaultValue={today()}
                    max={today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
}
