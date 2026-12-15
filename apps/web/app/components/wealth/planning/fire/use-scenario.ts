"use client";

import type { Dispatch, SetStateAction } from "react";
import { useRef, useState } from "react";
import { useInstanceIdentity } from "@/app/context/instance-config";
import { projectFire } from "@/lib/finance/fire";
import { boundedInteger, boundedNumber } from "@/lib/finance/validation";
import { randomUUID } from "@/lib/random-uuid";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealth, useWealthCommand } from "@/lib/wealth/client";
import {
    DEFAULT_PLANNING_SETTINGS,
    type PlanningSettings,
} from "@/lib/wealth/types";
import { scenarioResult } from "../scenario-result";

type FireScenario = {
    currency: string;
    hasMatchingPlan: boolean;
    hasMatchingPortfolio: boolean;
    hasSavedSettings: boolean;
    query: ReturnType<typeof useWealth>;
    plan: ReturnType<typeof useBudgetPlan>;
    cashFlowSource: string;
    setCashFlowSource: Dispatch<SetStateAction<string>>;
    settings: PlanningSettings;
    setSettings: Dispatch<SetStateAction<PlanningSettings>>;
    portfolioSource: string;
    setPortfolioSource: Dispatch<SetStateAction<string>>;
    portfolio: number;
    setPortfolio: Dispatch<SetStateAction<number>>;
    superBalance: number;
    setSuperBalance: Dispatch<SetStateAction<number>>;
    superContribution: number;
    setSuperContribution: Dispatch<SetStateAction<number>>;
    pending: boolean;
    saveMessage: string;
    setSaveMessage: Dispatch<SetStateAction<string>>;
    saveError: string | null;
    data: ReturnType<typeof useWealth>["data"];
    result: ReturnType<typeof projectFire> | null;
    error: string | null;
    save: () => Promise<void>;
    update: <Key extends keyof PlanningSettings>(
        key: Key,
        value: PlanningSettings[Key],
    ) => void;
};

/** Keep scenario amounts in one currency and reject incompatible connected reports. */
export const useFireScenario = (): FireScenario => {
    const { currency: defaultCurrency } = useInstanceIdentity();
    const [currency] = useState(defaultCurrency);
    const query = useWealth(1, "planning");
    const command = useWealthCommand();
    const plan = useBudgetPlan();
    const [cashFlowSource, setCashFlowSource] = useState("plan");
    const [manualSettings, setSettings] = useState<PlanningSettings>(() => ({
        ...DEFAULT_PLANNING_SETTINGS,
        currency,
    }));
    // A refresh may return the new default while this page still holds an older draft.
    const hasMatchingPlan = plan.data?.currency === currency;
    const settings = {
        ...manualSettings,
        currency,
        includeSuper: currency === "AUD" && manualSettings.includeSuper,
        ...(cashFlowSource === "plan" && hasMatchingPlan && plan.data
            ? {
                  annualIncome: plan.data.annualIncome,
                  annualExpenses: plan.data.annualExpenses,
              }
            : {}),
    };
    const [portfolioSource, setPortfolioSource] = useState("manual");
    const [portfolio, setPortfolio] = useState(0);
    const [superBalance, setSuperBalance] = useState(0);
    const [superContribution, setSuperContribution] = useState(0);
    const [pending, setPending] = useState(false);
    const [saveMessage, setSaveMessage] = useState("");
    const [saveError, setSaveError] = useState<string | null>(null);
    const request = useRef<{ body: string; id: string } | null>(null);

    /**
     * Changes one assumption and clears feedback from the previous saved scenario.
     *
     * @param key - The planning assumption to update.
     * @param value - The new value for that assumption.
     */
    const update = <K extends keyof PlanningSettings>(
        key: K,
        value: PlanningSettings[K],
    ): void => {
        setSettings((current) => ({ ...current, [key]: value }));
        setSaveMessage("");
    };
    const data = query.data;
    const hasMatchingPortfolio = data?.reportingCurrency === currency;
    const hasSavedSettings =
        hasMatchingPortfolio && (data?.planning.currency ?? "AUD") === currency;
    const { result, error } = scenarioResult(() => {
        if (cashFlowSource === "plan" && plan.data && !hasMatchingPlan)
            throw new RangeError(
                `Your connected budget is in ${plan.data.currency}. This scenario remains in ${currency}. Enter a scenario or reopen Planning to use the new reporting currency.`,
            );
        if (
            cashFlowSource === "plan" &&
            (!plan.data || plan.data.incomplete || plan.error)
        )
            throw new RangeError(
                plan.error
                    ? "Your connected plan could not be refreshed. Try again or enter a scenario."
                    : plan.data?.incomplete
                      ? "Complete the missing amounts in Budget, or enter a scenario, before projecting your savings."
                      : "Loading your connected income and commitments…",
            );
        boundedNumber(settings.annualIncome, "Annual take-home income");
        boundedNumber(
            settings.expectedReturn,
            "Expected nominal return",
            -20,
            30,
        );
        boundedNumber(settings.inflation, "Inflation", 0, 20);
        boundedNumber(settings.withdrawalRate, "Withdrawal rate", 0.1, 20);
        boundedInteger(
            settings.retirementAge,
            "Target age",
            settings.currentAge,
            100,
        );
        if (
            portfolioSource === "tracked" &&
            (!data ||
                !hasMatchingPortfolio ||
                data.summary.incomplete ||
                query.error)
        )
            throw new RangeError(
                "The tracked portfolio is unavailable or incomplete. Enter an accessible portfolio amount to continue.",
            );

        return projectFire({
            accessiblePortfolio:
                portfolioSource === "tracked" && data
                    ? data.summary.investable
                    : portfolio,
            annualSaving: settings.annualIncome - settings.annualExpenses,
            annualExpenses: settings.annualExpenses,
            nominalReturn: settings.expectedReturn,
            inflation: settings.inflation,
            withdrawalRate: settings.withdrawalRate,
            currentAge: settings.currentAge,
            targetAge: settings.retirementAge,
            superBalance: settings.includeSuper ? superBalance : 0,
            annualSuperContribution: settings.includeSuper
                ? superContribution
                : 0,
        });
    });

    /**
     * Persists the current valid FIRE assumptions while reusing the same request identity on
     * retry.
     */
    const save = async (): Promise<void> => {
        if (pending || !result) return;

        // Use a new request identity only after the assumptions have changed
        const body = JSON.stringify(settings);
        if (request.current?.body !== body)
            request.current = { body, id: randomUUID() };
        setPending(true);
        setSaveError(null);
        setSaveMessage("");
        try {
            await command({
                action: "planning.save",
                settings,
                requestId: request.current.id,
            });
            setSaveMessage("Planning assumptions saved.");
            request.current = null;
        } catch (failure) {
            setSaveError(
                failure instanceof Error
                    ? failure.message
                    : "Unable to save assumptions. Please try again.",
            );
        } finally {
            setPending(false);
        }
    };

    return {
        currency,
        hasMatchingPlan,
        hasMatchingPortfolio,
        hasSavedSettings,
        query,
        plan,
        cashFlowSource,
        setCashFlowSource,
        settings,
        setSettings,
        portfolioSource,
        setPortfolioSource,
        portfolio,
        setPortfolio,
        superBalance,
        setSuperBalance,
        superContribution,
        setSuperContribution,
        pending,
        saveMessage,
        setSaveMessage,
        saveError,
        data,
        result,
        error,
        save,
        update,
    };
};

export type FireScenarioState = ReturnType<typeof useFireScenario>;
