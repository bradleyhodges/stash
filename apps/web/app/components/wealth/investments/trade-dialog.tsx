"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconArrowsExchange, IconPlus } from "@tabler/icons-react";
import { useState } from "react";

import { useWealthCommand } from "@/lib/wealth/client";
import type { Holding, InvestmentKind } from "@/lib/wealth/types";

import { CurrencyField } from "../forms/currency-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { MoneyField, NumberField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { investmentLabels } from "./format";
import { HoldingSummary } from "./holding-summary";

export function TradeDialog({
    holding,
    ...control
}: { holding?: Holding } & EntryDialogControl) {
    const save = useWealthCommand();
    const [section, setSection] = useState("holding");

    return (
        <EntryDialog
            url={holding ? false : "/investments/new"}
            returnUrl="/investments#holdings"
            {...control}
            title={
                <span className="flex items-center gap-2">
                    <IconArrowsExchange
                        aria-hidden="true"
                        className="size-5 text-kumo-subtle"
                    />
                    Record trade
                </span>
            }
            description="Use the details from your broker's trade confirmation."
            successMessage="Trade recorded"
            submitLabel="Record trade"
            onOpen={() => setSection("holding")}
            tabsConfig={
                !holding
                    ? { value: section, onValueChange: setSection }
                    : undefined
            }
            tabsList={
                !holding ? (
                    <ViewTabsList
                        label="Trade details"
                        items={[
                            { value: "holding", label: "Holding" },
                            { value: "trade", label: "Trade & fees" },
                        ]}
                        triggerClassName="px-4 sm:px-6"
                    />
                ) : undefined
            }
            fieldsetClassName={
                !holding
                    ? "min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
                    : undefined
            }
            trigger={
                holding ? (
                    <Button variant="secondary" size="sm">
                        Trade
                    </Button>
                ) : (
                    <Button
                        variant="primary"
                        icon={<IconPlus className="size-4" />}
                    >
                        Record trade
                    </Button>
                )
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
                <HoldingSummary holding={holding} />
            ) : (
                <ViewTabsPanel value="holding" noWorkspaceStyles>
                    <FormSection>
                        <Field
                            name="name"
                            label="Holding name"
                            placeholder="e.g. Vanguard Australian Shares ETF"
                            maxLength={160}
                            required
                        />
                        <FormGrid>
                            <Field
                                name="symbol"
                                label="Exchange and symbol"
                                placeholder="e.g. ASX:VAS"
                                maxLength={32}
                                required
                            />
                            <SelectField
                                name="type"
                                label="Holding type"
                                defaultValue="etf"
                                required
                            >
                                {Object.entries(investmentLabels).map(
                                    ([value, label]) => (
                                        <option key={value} value={value}>
                                            {label}
                                        </option>
                                    ),
                                )}
                            </SelectField>
                        </FormGrid>
                        <CurrencyField />
                    </FormSection>
                </ViewTabsPanel>
            )}
            {holding ? (
                <TradeFields holding={holding} />
            ) : (
                <ViewTabsPanel value="trade" noWorkspaceStyles>
                    <TradeFields />
                </ViewTabsPanel>
            )}
        </EntryDialog>
    );
}

function TradeFields({ holding }: { holding?: Holding }) {
    return (
        <div className="space-y-6">
            <FormSection title="Trade details">
                <FormGrid>
                    <SelectField
                        name="side"
                        label="Trade type"
                        defaultValue="buy"
                        required
                    >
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
                <FormGrid>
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
                </FormGrid>
            </FormSection>
            <FormSection
                title="Costs"
                description="Enter fees in the trade currency, separate from the price per unit."
            >
                <MoneyField
                    currency={holding?.currency}
                    name="fees"
                    label="Brokerage and fees"
                    defaultValue={0}
                />
            </FormSection>
        </div>
    );
}
