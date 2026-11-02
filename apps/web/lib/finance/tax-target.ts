import {
    estimateTaxPlanning,
    type TaxPlanningEstimate,
    type TaxPlanningInput,
} from "./tax-planning";
import { boundedNumber, roundMoney } from "./validation";

/** The UI must apply this same patch atomically when accepting a target salary. */
export function targetSalaryInput(
    input: TaxPlanningInput,
    salary: number,
): TaxPlanningInput {
    return {
        ...input,
        salary,
        period: "annual",
        salaryIncludesSuper: false,
        workFraction: 100,
        purchasedLeaveWeeks: 0,
    };
}

export type TargetSalaryResult =
    | {
          status: "solved";
          salary: number;
          estimate: TaxPlanningEstimate;
          targetAnnualNet: number;
          difference: number;
      }
    | { status: "unsupported"; reasons: string[] };

/** Finds an annual cash salary reaching the annual net target with all other adjustments retained. */
export function solveTargetSalary(
    input: TaxPlanningInput,
    targetAnnualNet: number,
): TargetSalaryResult {
    boundedNumber(targetAnnualNet, "Target annual take-home pay", 0, 1e9);
    const original = estimateTaxPlanning(input);
    if (original.status !== "estimated") return original;
    const evaluate = (cents: number) =>
        estimateTaxPlanning(targetSalaryInput(input, cents / 100));
    const zero = evaluate(0);
    if (zero.status === "estimated" && zero.annualTakeHome >= targetAnnualNet)
        return {
            status: "solved",
            salary: 0,
            estimate: zero,
            targetAnnualNet,
            difference: roundMoney(zero.annualTakeHome - targetAnnualNet),
        };
    let high = Math.min(1e11, Math.round(original.cashSalary * 100));
    let highResult = evaluate(high);
    if (highResult.status !== "estimated") return highResult;
    let low = 0;

    // A supported upper salary can be below target after a tax cliff, even though
    // a smaller salary reaches it. Locate these transitions using engine outputs.
    const beforeCliffs = (
        ceiling: number,
        ceilingResult: TaxPlanningEstimate,
    ) => {
        const before = (
            crossed: (estimate: TaxPlanningEstimate) => boolean,
            upper = ceiling,
        ) => {
            let lower = 0;
            while (upper - lower > 1) {
                const middle = Math.floor((lower + upper) / 2);
                const estimate = evaluate(middle);
                if (estimate.status === "estimated" && crossed(estimate))
                    upper = middle;
                else lower = middle;
            }
            const estimate = evaluate(lower);

            return estimate.status === "estimated" && !crossed(estimate)
                ? { cents: lower, estimate }
                : null;
        };
        let surchargeCeiling = ceiling;
        let surchargeRate = ceilingResult.medicareSurchargeRate;
        while (surchargeRate > 0) {
            const candidate = before(
                (estimate) => estimate.medicareSurchargeRate >= surchargeRate,
                surchargeCeiling,
            );
            if (!candidate) break;
            if (candidate.estimate.annualTakeHome >= targetAnnualNet)
                return candidate;
            surchargeCeiling = candidate.cents;
            surchargeRate = candidate.estimate.medicareSurchargeRate;
        }
        // Low-family-income HELP exemptions and the end of SAPTO can also cause a cliff.
        const transitions = [
            ...(ceilingResult.helpRepayment > 0
                ? [
                      (estimate: TaxPlanningEstimate) =>
                          estimate.helpRepayment > 0,
                  ]
                : []),
            ...(input.seniorStatus !== "none" &&
            ceilingResult.seniorOffsetApplied === 0
                ? [
                      (estimate: TaxPlanningEstimate) =>
                          estimate.incomeTaxBeforeOffset > 0 &&
                          estimate.seniorOffsetApplied === 0,
                  ]
                : []),
        ];
        for (const crossed of transitions) {
            const candidate = before(crossed);
            if (
                candidate &&
                candidate.estimate.annualTakeHome >= targetAnnualNet
            )
                return candidate;
        }

        return null;
    };
    // When a cap prevents a larger salary, locate the last supported salary rather than silently changing super settings.
    while (highResult.annualTakeHome < targetAnnualNet) {
        low = high;
        const next = Math.min(1e11, Math.max(high * 2, 100000));
        if (next === high) {
            const candidate = beforeCliffs(high, highResult);
            if (candidate) {
                high = candidate.cents;
                highResult = candidate.estimate;
                low = 0;
                break;
            }

            return {
                status: "unsupported",
                reasons: [
                    "No supported salary was found within the search limit of $1 billion a year.",
                ],
            };
        }
        const nextResult = evaluate(next);
        if (nextResult.status !== "estimated") {
            let invalid = next;
            let valid = high;
            let validResult = highResult;
            while (invalid - valid > 1) {
                const middle = Math.floor((valid + invalid) / 2);
                const candidate = evaluate(middle);
                if (candidate.status === "estimated") {
                    valid = middle;
                    validResult = candidate;
                } else invalid = middle;
            }
            if (validResult.annualTakeHome < targetAnnualNet) {
                const candidate = beforeCliffs(valid, validResult);
                if (!candidate)
                    return {
                        status: "unsupported",
                        reasons: [
                            "No supported salary was found for this target before reaching the current contribution limit.",
                            ...nextResult.reasons,
                        ],
                    };
                valid = candidate.cents;
                validResult = candidate.estimate;
                low = 0;
            }
            high = valid;
            highResult = validResult;
            break;
        }
        high = next;
        highResult = nextResult;
    }
    // Preserve a below-target/at-target bracket. Tax cliffs can have multiple solutions;
    // this finds a supported solution and makes no claim to a global minimum salary.
    while (high - low > 1) {
        const middle = Math.floor((high + low) / 2);
        const result = evaluate(middle);
        if (
            result.status !== "estimated" ||
            result.annualTakeHome < targetAnnualNet
        )
            low = middle;
        else {
            high = middle;
            highResult = result;
        }
    }

    return {
        status: "solved",
        salary: high / 100,
        estimate: highResult,
        targetAnnualNet,
        difference: roundMoney(highResult.annualTakeHome - targetAnnualNet),
    };
}
