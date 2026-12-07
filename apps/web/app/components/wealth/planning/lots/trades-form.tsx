import { Button } from "@repo/design-system/components/button";
import { IconPlus } from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import { today } from "../../forms/values";
import { EmptyState } from "../../shared/empty-state";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { ScenarioCurrency } from "../scenario-currency";
import { TradeFields } from "./trade-fields";
import type { LotsScenarioState } from "./use-scenario";

export const TradesForm = ({
    state,
    heading,
}: {
    state: LotsScenarioState;
    heading: ReactNode;
}): JSX.Element => {
    const { trades, setTrades, nextId, setNextId, currency } = state;

    return (
        <Section>
            <SectionHeader>
                {heading}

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
                                currency,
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
            </SectionHeader>

            <SectionContent>
                <ScenarioCurrency currency={currency} />

                {trades.length === 0 ? (
                    <EmptyState
                        title="Build a trade scenario"
                        description="Add purchases and disposals to see how FIFO matches investment lots."
                    />
                ) : (
                    <div className="space-y-4">
                        {trades.map((trade, index) => (
                            <TradeFields
                                key={trade.id}
                                state={state}
                                trade={trade}
                                index={index}
                            />
                        ))}
                    </div>
                )}
            </SectionContent>
        </Section>
    );
};
