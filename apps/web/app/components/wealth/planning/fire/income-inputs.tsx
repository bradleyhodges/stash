import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import { SelectField } from "../../forms/select-field";
import { TextLink } from "../../shared/text-link";
import { PlanningNumber } from "../fields/number";
import type { FireScenarioState } from "./use-scenario";

export const IncomeInputs = ({
    state,
}: {
    state: FireScenarioState;
}): JSX.Element => {
    const {
        cashFlowSource,
        setCashFlowSource,
        settings,
        setSettings,
        plan,
        update,
        currency,
        hasMatchingPlan,
    } = state;

    return (
        <>
            <SelectField
                label="Income and spending source"
                value={cashFlowSource}
                onValueChange={(value) => {
                    if (value === "manual" && hasMatchingPlan)
                        setSettings(settings);
                    setCashFlowSource(value);
                }}
                hint="Your connected plan stays up to date with employment, rent, loan repayments and budget items."
            >
                <option value="plan">Use my connected budget</option>

                <option value="manual">Enter a scenario</option>
            </SelectField>

            {cashFlowSource === "plan" ? (
                <div className="space-y-3 rounded-xl border border-kumo-line bg-kumo-tint/30 p-4 text-sm">
                    <div className="flex justify-between gap-4">
                        <span>Annual take-home income & rent</span>

                        <span className="font-medium tabular-nums">
                            {hasMatchingPlan
                                ? money(settings.annualIncome, currency)
                                : plan.data
                                  ? "Unavailable"
                                  : "Loading…"}
                        </span>
                    </div>

                    <div className="flex justify-between gap-4">
                        <span>Annual planned spending</span>

                        <span className="font-medium tabular-nums">
                            {hasMatchingPlan
                                ? money(settings.annualExpenses, currency)
                                : plan.data
                                  ? "Unavailable"
                                  : "Loading…"}
                        </span>
                    </div>

                    <TextLink href="/budget">Review my budget</TextLink>

                    <p className="leading-5 text-kumo-subtle">
                        Annualised from your current monthly plan. Add everyday
                        spending, property costs and tax allowances in Budget.
                        Future pay changes and loan payoffs are not forecast
                        automatically.
                    </p>
                </div>
            ) : (
                <>
                    <PlanningNumber
                        label="Annual take-home income"
                        currency={currency}
                        value={settings.annualIncome}
                        onValueChange={(value) => update("annualIncome", value)}
                        hint="After tax and any payroll deductions."
                    />

                    <PlanningNumber
                        label="Annual spending"
                        currency={currency}
                        value={settings.annualExpenses}
                        onValueChange={(value) =>
                            update("annualExpenses", value)
                        }
                        hint="All spending, including debt repayments. The remaining income is invested."
                    />
                </>
            )}
        </>
    );
};
