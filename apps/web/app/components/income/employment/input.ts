import { employmentInputSchema } from "@/lib/income/schemas";
import type {
    Employment,
    EmploymentInput,
    PayFrequency,
} from "@/lib/income/types";
import { fieldText } from "../../wealth/forms/values";
import { optionalNumber, optionalText } from "../shared/values";

/**
 * Converts the payroll dialog to the employment command payload.
 *
 * @param form - The submitted fields across the employer, pay, bonus and tax tabs.
 * @param employer - The existing linked employer when editing an employment record.
 *
 * @returns The payload, including explicit nulls for disabled or cleared controls.
 */
export const readEmployment = (
    form: FormData,
    employer?: Employment["employer"],
): EmploymentInput => {
    // Clear optional payroll settings when their controls are disabled
    const paysBonuses = form.get("paysBonuses") === "on";
    const salarySacrifice = form.get("salarySacrificeEnabled") === "on";
    const voluntarySuper = form.get("voluntarySuperEnabled") === "on";
    const proRata =
        fieldText(form, "type") !== "full" &&
        optionalNumber(form, "proRataCasualHours") !== null;

    const payFrequency = fieldText(form, "payFrequency") as PayFrequency;
    const input: EmploymentInput = {
        employer: {
            ...(employer ? { id: employer.id } : {}),
            legalName: fieldText(form, "legalName"),
            abn: optionalText(form, "abn")?.replaceAll(/\s/g, "") ?? null,
            domain: optionalText(form, "domain"),
        },
        type: fieldText(form, "type") as EmploymentInput["type"],
        status: fieldText(form, "status") as EmploymentInput["status"],
        startDate: fieldText(form, "startDate"),
        resignDate: optionalText(form, "resignDate"),
        endDate: optionalText(form, "endDate"),
        annualSalary: optionalNumber(form, "annualSalary"),
        netPay: optionalNumber(form, "netPay"),
        nextPayDate: optionalText(form, "nextPayDate"),
        currency: fieldText(form, "currency"),
        payFrequency,
        payDayOfWeek: optionalNumber(form, "payDayOfWeek"),
        payDayOfMonth: ["m", "x2m", "2m"].includes(payFrequency)
            ? optionalNumber(form, "payDayOfMonth")
            : null,
        secondPayDayOfMonth:
            payFrequency === "x2m"
                ? optionalNumber(form, "secondPayDayOfMonth")
                : null,
        annualBonusAmount:
            paysBonuses && fieldText(form, "bonusType") === "amount"
                ? optionalNumber(form, "annualBonusAmount")
                : null,
        annualBonusPercent:
            paysBonuses && fieldText(form, "bonusType") === "percent"
                ? optionalNumber(form, "annualBonusPercent")
                : null,
        bonusFrequency: paysBonuses
            ? (optionalText(
                  form,
                  "bonusFrequency",
              ) as EmploymentInput["bonusFrequency"])
            : null,
        superPercent: optionalNumber(form, "superPercent"),
        claimTaxFreeThreshold: form.get("claimTaxFreeThreshold") === "on",
        linkedAccountId: optionalText(form, "linkedAccountId"),
        proRataCasualHours: proRata
            ? optionalNumber(form, "proRataCasualHours")
            : null,
        proRataCasualUnit: proRata
            ? (fieldText(
                  form,
                  "proRataCasualUnit",
              ) as EmploymentInput["proRataCasualUnit"])
            : null,
        proRataCasualPeriod: proRata
            ? (fieldText(
                  form,
                  "proRataCasualPeriod",
              ) as EmploymentInput["proRataCasualPeriod"])
            : null,
        salarySacrificeAmount: salarySacrifice
            ? optionalNumber(form, "salarySacrificeAmount")
            : null,
        salarySacrificeFrequency: salarySacrifice
            ? (fieldText(form, "salarySacrificeFrequency") as PayFrequency)
            : null,
        voluntarySuperAmount: voluntarySuper
            ? optionalNumber(form, "voluntarySuperAmount")
            : null,
    };

    return input;
};

/**
 * Runs the shared employment schema before submission.
 *
 * @param form - The employment dialog payload.
 * @param employer - The existing employer association used by the dialog.
 *
 * @returns The validation messages keyed by the fields that display them.
 */
export const validateEmployment = (
    form: FormData,
    employer?: Employment["employer"],
): Record<string, string> => {
    const parsed = employmentInputSchema.safeParse(
        readEmployment(form, employer),
    );
    if (parsed.success) return {};

    // The dialog mounts employer fields without the command payload's employer prefix
    return Object.fromEntries(
        parsed.error.issues.map((issue) => [
            issue.path[0] === "employer"
                ? String(issue.path[1])
                : String(issue.path[0]),
            issue.message,
        ]),
    );
};
