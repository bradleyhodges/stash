import { boundedInteger, boundedNumber } from "./validation";

export interface FireScenario {
    accessiblePortfolio: number;
    /** Annual after-tax contributions in today's purchasing power; may be negative. */
    annualSaving: number;
    annualExpenses: number;
    nominalReturn: number;
    inflation: number;
    withdrawalRate: number;
    currentAge: number;
    targetAge: number;
    /** Optional, separately displayed; never used to establish accessible FIRE. */
    superBalance?: number;
    annualSuperContribution?: number;
    maxYears?: number;
}
export interface FireYear {
    year: number;
    age: number;
    accessible: number;
    super: number;
}
export interface FireProjection {
    realReturn: number;
    targetPortfolio: number;
    yearsToFire: number | null;
    atTargetAge: FireYear;
    depletedAfterYears: number | null;
    trajectory: FireYear[];
}

/** Constant real return, end-of-year real contributions; no tax, volatility or super access assumption. */
export function projectFire(scenario: FireScenario): FireProjection {
    const {
        accessiblePortfolio,
        annualSaving,
        annualExpenses,
        nominalReturn,
        inflation,
        withdrawalRate,
        currentAge,
        targetAge,
        superBalance = 0,
        annualSuperContribution = 0,
        maxYears = 100,
    } = scenario;
    boundedNumber(accessiblePortfolio, "Accessible portfolio");
    boundedNumber(annualSaving, "Annual saving", -1e12);
    boundedNumber(annualExpenses, "Annual expenses");
    boundedNumber(nominalReturn, "Nominal return", -99, 100);
    boundedNumber(inflation, "Inflation", 0, 100);
    boundedNumber(withdrawalRate, "Withdrawal rate", 0.1, 100);
    boundedInteger(currentAge, "Current age", 18, 100);
    boundedInteger(targetAge, "Target age", currentAge, 120);
    boundedNumber(superBalance, "Super balance");
    boundedNumber(annualSuperContribution, "Annual super contribution");
    boundedInteger(
        maxYears,
        "Projection years",
        Math.max(1, targetAge - currentAge),
        100,
    );
    const realReturn = (1 + nominalReturn / 100) / (1 + inflation / 100) - 1;
    const targetPortfolio = annualExpenses / (withdrawalRate / 100);
    let accessible = accessiblePortfolio;
    let superValue = superBalance;
    let yearsToFire: number | null = accessible >= targetPortfolio ? 0 : null;
    let depletedAfterYears: number | null = null;
    const trajectory: FireYear[] = [
        { year: 0, age: currentAge, accessible, super: superValue },
    ];
    for (let year = 1; year <= maxYears; year++) {
        const nextAccessible = accessible * (1 + realReturn) + annualSaving;
        if (nextAccessible < 0 && depletedAfterYears === null)
            depletedAfterYears = year;
        accessible = Math.max(0, nextAccessible);
        superValue = superValue * (1 + realReturn) + annualSuperContribution;
        if (!Number.isFinite(accessible) || !Number.isFinite(superValue))
            throw new RangeError(
                "This scenario exceeds the supported calculation range.",
            );
        trajectory.push({
            year,
            age: currentAge + year,
            accessible,
            super: superValue,
        });
        if (accessible >= targetPortfolio && yearsToFire === null)
            yearsToFire = year;
    }
    return {
        realReturn,
        targetPortfolio,
        yearsToFire,
        atTargetAge: trajectory[targetAge - currentAge],
        depletedAfterYears,
        trajectory,
    };
}
