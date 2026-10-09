"use client";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { calculateFifo, type FifoTrade } from "@/lib/finance/fifo";
import { dateLabel, money } from "@/lib/wealth/format";
import { Field, SelectField, today } from "./form";
import {
    PlanningCheck,
    PlanningError,
    PlanningNumber,
    scenarioResult,
} from "./planning-common";
import { EmptyState, Metrics, Notice, Section } from "./workspace";

/** Manual isolated scenario: paginated investment records must never be treated as complete tax history. */
export function PlanningLots() {
    const [trades, setTrades] = useState<FifoTrade[]>([]);
    const [confirmed, setConfirmed] = useState(false);
    const [nextId, setNextId] = useState(1);
    const update = <K extends keyof FifoTrade>(
        id: string,
        key: K,
        value: FifoTrade[K],
    ) => {
        setTrades((current) =>
            current.map((trade) =>
                trade.id === id ? { ...trade, [key]: value } : trade,
            ),
        );
    };
    const calculation =
        confirmed && trades.length
            ? scenarioResult(() =>
                  calculateFifo(trades, { historyComplete: confirmed }),
              )
            : null;
    const summary = calculation?.result?.summary[0];
    return (
        <Collapsible className="border-kumo-line border-t pt-5">
            <CollapsibleTrigger className="min-h-10 w-full cursor-pointer text-left font-medium text-sm focus-visible:outline-2 focus-visible:outline-primary">
                Explore realised gains with a FIFO scenario
            </CollapsibleTrigger>
            <CollapsibleContent keepMounted>
                <div className="mt-5 space-y-5">
                    <Notice>
                        Enter the complete trade sequence for one AUD
                        investment. This local scenario does not read your
                        account history. Purchase brokerage enters cost base;
                        sale brokerage reduces proceeds. Trades on the same day
                        follow the order entered. Corporate actions, transfers,
                        cost-base adjustments and pre-22 September 1999
                        acquisitions are unsupported.
                    </Notice>
                    <Section
                        title="Scenario trades"
                        help="Values are local to this page and are not saved as investment transactions."
                        actions={
                            <Button
                                variant="secondary"
                                disabled={trades.length >= 100}
                                icon={<IconPlus className="size-4" />}
                                onClick={() => {
                                    setTrades((current) => [
                                        ...current,
                                        {
                                            id: String(nextId),
                                            holdingId: "scenario",
                                            currency: "AUD",
                                            side: "buy",
                                            date: today(),
                                            units: 0,
                                            price: 0,
                                            fees: 0,
                                        },
                                    ]);
                                    setNextId((id) => id + 1);
                                }}
                            >
                                Add trade
                            </Button>
                        }
                    >
                        {trades.length === 0 ? (
                            <EmptyState
                                title="Build a trade scenario"
                                description="Add purchases and disposals to see how FIFO matches investment lots."
                            />
                        ) : (
                            <div className="space-y-4">
                                {trades.map((trade, index) => (
                                    <fieldset
                                        key={trade.id}
                                        className="space-y-3 border border-kumo-line p-4"
                                    >
                                        <legend className="px-1 text-kumo-subtle text-sm">
                                            Trade {index + 1}
                                        </legend>
                                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                                            <SelectField
                                                label="Trade"
                                                value={trade.side}
                                                onValueChange={(value) =>
                                                    update(
                                                        trade.id,
                                                        "side",
                                                        value as "buy" | "sell",
                                                    )
                                                }
                                            >
                                                <option value="buy">Buy</option>
                                                <option value="sell">
                                                    Sell
                                                </option>
                                            </SelectField>
                                            <Field
                                                type="date"
                                                label="Contract date"
                                                value={trade.date}
                                                onValueChange={(value) =>
                                                    update(
                                                        trade.id,
                                                        "date",
                                                        value,
                                                    )
                                                }
                                            />
                                            <PlanningNumber
                                                label="Units"
                                                min="0.00000001"
                                                step="0.00000001"
                                                value={trade.units}
                                                onValueChange={(value) =>
                                                    update(
                                                        trade.id,
                                                        "units",
                                                        value,
                                                    )
                                                }
                                            />
                                            <PlanningNumber
                                                label="Unit price (AUD)"
                                                value={trade.price}
                                                onValueChange={(value) =>
                                                    update(
                                                        trade.id,
                                                        "price",
                                                        value,
                                                    )
                                                }
                                            />
                                            <PlanningNumber
                                                label="Brokerage (AUD)"
                                                value={trade.fees}
                                                onValueChange={(value) =>
                                                    update(
                                                        trade.id,
                                                        "fees",
                                                        value,
                                                    )
                                                }
                                            />
                                            <div className="flex items-end">
                                                <Button
                                                    variant="secondary"
                                                    aria-label={`Remove trade ${index + 1}`}
                                                    icon={
                                                        <IconTrash className="size-4" />
                                                    }
                                                    onClick={() =>
                                                        setTrades((current) =>
                                                            current.filter(
                                                                (item) =>
                                                                    item.id !==
                                                                    trade.id,
                                                            ),
                                                        )
                                                    }
                                                >
                                                    Remove
                                                </Button>
                                            </div>
                                        </div>
                                    </fieldset>
                                ))}
                            </div>
                        )}
                    </Section>
                    {trades.length > 0 && (
                        <PlanningCheck
                            label="This is the complete acquisition and disposal history for this scenario"
                            checked={confirmed}
                            onChange={setConfirmed}
                        />
                    )}
                    <PlanningError message={calculation?.error ?? null} />
                    {summary && (
                        <Metrics
                            items={[
                                {
                                    label: "Realised gain / loss",
                                    value: money(summary.realisedGain),
                                },
                                {
                                    label: "Gains before losses",
                                    value: money(summary.capitalGains),
                                },
                                {
                                    label: "Capital losses",
                                    value: money(summary.capitalLosses),
                                },
                                {
                                    label: "Gains held over 12 months",
                                    value: money(summary.longHeldGains),
                                    detail: "Holding period only; no tax discount applied",
                                },
                            ]}
                        />
                    )}
                    {calculation?.result &&
                        calculation.result.sales.length > 0 && (
                            <Section title="Matched disposal lots">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Sold</TableHead>
                                            <TableHead>Acquired</TableHead>
                                            <TableHead className="text-right">
                                                Units
                                            </TableHead>
                                            <TableHead className="text-right">
                                                Cost base
                                            </TableHead>
                                            <TableHead className="text-right">
                                                Net proceeds
                                            </TableHead>
                                            <TableHead className="text-right">
                                                Gain / loss
                                            </TableHead>
                                            <TableHead>
                                                Holding period
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {calculation.result.sales.flatMap(
                                            (sale) =>
                                                sale.lots.map((lot) => (
                                                    <TableRow
                                                        key={`${sale.tradeId}-${lot.acquisitionId}`}
                                                    >
                                                        <TableCell>
                                                            {dateLabel(
                                                                sale.date,
                                                            )}
                                                        </TableCell>
                                                        <TableCell>
                                                            {dateLabel(
                                                                lot.acquired,
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-right tabular-nums">
                                                            {lot.units}
                                                        </TableCell>
                                                        <TableCell className="text-right tabular-nums">
                                                            {money(
                                                                lot.costBase,
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-right tabular-nums">
                                                            {money(
                                                                lot.netProceeds,
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-right tabular-nums">
                                                            {money(lot.gain)}
                                                        </TableCell>
                                                        <TableCell>
                                                            {lot.heldOverTwelveMonths
                                                                ? "Over 12 months"
                                                                : "12 months or less"}
                                                        </TableCell>
                                                    </TableRow>
                                                )),
                                        )}
                                    </TableBody>
                                </Table>
                            </Section>
                        )}
                    <p className="text-kumo-subtle text-sm leading-6">
                        FIFO is a scenario choice, not the only tax lot
                        selection method. Gains are before any capital loss
                        offsets or discount and are not taxable capital gains.
                        Confirm the tax year and all adjustments with your
                        records.{" "}
                        <a
                            href="https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/calculating-your-cgt/cgt-discount"
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary underline-offset-4 hover:underline"
                        >
                            ATO: CGT discount and holding periods
                        </a>
                        .
                    </p>
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
}
