"use client";

import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import {
    estimateFamilyBenefits,
    type FamilyBenefitChild,
    type FamilyBenefitMaintenanceCase,
    type FamilyBenefitsInput,
} from "@/lib/finance/family-benefits";
import type {
    TaxPlanningEstimate,
    TaxPlanningInput,
} from "@/lib/finance/tax-planning";
import { scenarioResult } from "../scenario-result";

type HouseholdInput = Omit<
    FamilyBenefitsInput,
    "year" | "adjustedTaxableIncome" | "partnered"
> & {
    foreignIncomeAdjustment: number;
    taxFreeBenefits: number;
    childSupportPaid: number;
};

const INITIAL_HOUSEHOLD: HouseholdInput = {
    spouseAdjustedTaxableIncome: 0,
    residencyEligible: false,
    supplementsEligible: false,
    children: [],
    maintenanceCases: [],
    foreignIncomeAdjustment: 0,
    taxFreeBenefits: 0,
    childSupportPaid: 0,
    paidParentalLeaveDays: 0,
};

type FamilyBenefitsScenario = {
    enabled: boolean;
    setEnabled: Dispatch<SetStateAction<boolean>>;
    household: HouseholdInput;
    input: FamilyBenefitsInput;
    update: <Key extends keyof HouseholdInput>(
        key: Key,
        value: HouseholdInput[Key],
    ) => void;
    estimate: ReturnType<typeof estimateFamilyBenefits> | null;
    error: string | null;
    updateChild: (id: string, changes: Partial<FamilyBenefitChild>) => void;
    updateCase: (
        id: string,
        changes: Partial<FamilyBenefitMaintenanceCase>,
    ) => void;
    reset: () => void;
};

/** Keeps household assumptions separate from Medicare's different dependant and income tests. */
export const useFamilyBenefits = (
    tax: TaxPlanningInput,
    estimate: TaxPlanningEstimate | null,
): FamilyBenefitsScenario => {
    const [enabled, setEnabled] = useState(false);
    const [household, setHousehold] = useState(INITIAL_HOUSEHOLD);
    const update = <K extends keyof HouseholdInput>(
        key: K,
        value: HouseholdInput[K],
    ) => setHousehold((current) => ({ ...current, [key]: value }));
    const input: FamilyBenefitsInput = {
        ...household,
        year: tax.year,
        partnered: tax.hasSpouse,
        adjustedTaxableIncome: Math.max(
            0,
            (estimate?.adjustedTaxableIncome ?? 0) +
                household.foreignIncomeAdjustment +
                household.taxFreeBenefits -
                household.childSupportPaid,
        ),
        spouseAdjustedTaxableIncome: tax.hasSpouse
            ? household.spouseAdjustedTaxableIncome
            : 0,
    };
    const calculation = scenarioResult(() => {
        for (const value of [
            household.foreignIncomeAdjustment,
            household.taxFreeBenefits,
            household.childSupportPaid,
        ]) {
            if (!Number.isFinite(value) || value < 0 || value > 1e12)
                throw new RangeError(
                    "Enter valid household income adjustments.",
                );
        }

        return enabled && estimate ? estimateFamilyBenefits(input) : null;
    });

    return {
        enabled,
        setEnabled,
        household,
        input,
        update,
        estimate: calculation.result,
        error: calculation.error,
        updateChild: (id: string, changes: Partial<FamilyBenefitChild>) =>
            setHousehold((current) => ({
                ...current,
                children: current.children.map((child) =>
                    child.id === id ? { ...child, ...changes } : child,
                ),
            })),
        updateCase: (
            id: string,
            changes: Partial<FamilyBenefitMaintenanceCase>,
        ) =>
            setHousehold((current) => ({
                ...current,
                maintenanceCases: current.maintenanceCases?.map((item) =>
                    item.id === id ? { ...item, ...changes } : item,
                ),
            })),
        reset: () => {
            setEnabled(false);
            setHousehold(INITIAL_HOUSEHOLD);
        },
    };
};

export type FamilyBenefitsState = ReturnType<typeof useFamilyBenefits>;
