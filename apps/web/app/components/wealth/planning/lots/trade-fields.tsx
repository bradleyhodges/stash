import { Button } from "@repo/design-system/components/button";
import { IconTrash } from "@tabler/icons-react";
import type { JSX } from "react";
import { Field } from "../../forms/field";
import { SelectField } from "../../forms/select-field";
import { PlanningNumber } from "../fields/number";
import type { LotsScenarioState } from "./use-scenario";

export const TradeFields = ({
    state,
    trade,
    index,
}: {
    state: LotsScenarioState;
    trade: LotsScenarioState["trades"][number];
    index: number;
}): JSX.Element => {
    const { update, setTrades } = state;

    return (
        <fieldset
            key={trade.id}
            className="space-y-3 border border-kumo-line p-4"
        >
            <legend className="px-1 text-sm text-kumo-subtle">
                Trade {index + 1}
            </legend>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <SelectField
                    label="Trade"
                    value={trade.side}
                    onValueChange={(value) =>
                        update(trade.id, "side", value as "buy" | "sell")
                    }
                >
                    <option value="buy">Buy</option>

                    <option value="sell">Sell</option>
                </SelectField>

                <Field
                    type="date"
                    label="Contract date"
                    value={trade.date}
                    onValueChange={(value) => update(trade.id, "date", value)}
                />

                <PlanningNumber
                    label="Units"
                    min="0.00000001"
                    step="0.00000001"
                    value={trade.units}
                    onValueChange={(value) => update(trade.id, "units", value)}
                />

                <PlanningNumber
                    label="Unit price"
                    currency={trade.currency}
                    value={trade.price}
                    onValueChange={(value) => update(trade.id, "price", value)}
                />

                <PlanningNumber
                    label="Brokerage"
                    currency={trade.currency}
                    value={trade.fees}
                    onValueChange={(value) => update(trade.id, "fees", value)}
                />

                <div className="flex items-end">
                    <Button
                        variant="secondary"
                        aria-label={`Remove trade ${index + 1}`}
                        icon={<IconTrash className="size-4" />}
                        onClick={() =>
                            setTrades((current) =>
                                current.filter((item) => item.id !== trade.id),
                            )
                        }
                    >
                        Remove
                    </Button>
                </div>
            </div>
        </fieldset>
    );
};
