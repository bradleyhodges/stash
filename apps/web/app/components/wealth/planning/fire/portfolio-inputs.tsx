import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import { SelectField } from "../../forms/select-field";
import { PlanningNumber } from "../fields/number";
import type { FireScenarioState } from "./use-scenario";

export const PortfolioInputs = ({
    state,
}: {
    state: FireScenarioState;
}): JSX.Element => {
    const {
        portfolioSource,
        setPortfolioSource,
        portfolio,
        setPortfolio,
        data,
        query,
        currency,
        hasMatchingPortfolio,
    } = state;

    return (
        <>
            <SelectField
                label="Accessible portfolio source"
                value={portfolioSource}
                onValueChange={(value) => setPortfolioSource(value)}
                hint="Primary residence, vehicles and super are excluded from accessible FIRE assets."
            >
                <option value="manual">Enter an accessible amount</option>

                <option
                    value="tracked"
                    disabled={
                        !data ||
                        !hasMatchingPortfolio ||
                        data.summary.incomplete ||
                        !!query.error
                    }
                >
                    Tracked {currency} investable assets
                    {data?.summary.incomplete ? " · incomplete" : ""}
                </option>
            </SelectField>

            {portfolioSource === "manual" ? (
                <PlanningNumber
                    label="Accessible portfolio"
                    currency={currency}
                    help="Include savings and investments you can use before accessing super. Exclude your home unless this scenario explicitly assumes selling it, and keep super in its separate field."
                    value={portfolio}
                    onValueChange={setPortfolio}
                    hint="Investments and available cash you can use before accessing super. Account for debt and assets you do not intend to sell."
                />
            ) : (
                <div className="space-y-1.5">
                    <p className="text-sm font-medium">
                        Tracked {currency} investable assets
                    </p>

                    <p className="py-2 font-semibold tabular-nums">
                        {hasMatchingPortfolio
                            ? money(data?.summary.investable, currency)
                            : "Unavailable"}
                    </p>

                    <p className="text-sm leading-5 text-kumo-subtle">
                        Assets before debt, based on recorded balances and
                        prices. Switch to a manual amount to deduct debt or
                        unavailable assets.
                        {data?.summary.excludedCurrencies.length
                            ? ` Excludes ${data.summary.excludedCurrencies.join(", ")}.`
                            : ""}
                    </p>
                </div>
            )}
        </>
    );
};
