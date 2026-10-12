"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Holding, InvestmentKind } from "@/lib/wealth/types";
import { CurrencyField } from "../forms/currency-field";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField, NumberField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";

export function TradeDialog({ holding }: { holding?: Holding }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            url={holding ? false : "/investments/new"}
            returnUrl="/investments#holdings"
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
