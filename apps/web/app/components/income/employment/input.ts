import type {
    Employment,
    EmploymentInput,
    PayFrequency,
} from "@/lib/income/types";
import { fieldText } from "../../wealth/forms/values";
import { optionalNumber, optionalText } from "../shared/values";
/** Read the dialog payload without changing nullable amounts or pay-cycle fields. */
export function readEmployment(
    form: FormData,
    employer?: Employment["employer"],
): EmploymentInput {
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
        payFrequency: fieldText(form, "payFrequency") as PayFrequency,
        payDayOfWeek: optionalNumber(form, "payDayOfWeek"),
        payDayOfMonth: optionalNumber(form, "payDayOfMonth"),
        secondPayDayOfMonth: optionalNumber(form, "secondPayDayOfMonth"),
        annualBonusAmount: optionalNumber(form, "annualBonusAmount"),
        annualBonusPercent: optionalNumber(form, "annualBonusPercent"),
        bonusFrequency: optionalText(
            form,
            "bonusFrequency",
        ) as EmploymentInput["bonusFrequency"],
        superPercent: optionalNumber(form, "superPercent"),
        claimTaxFreeThreshold: form.get("claimTaxFreeThreshold") === "on",
        linkedAccountId: optionalText(form, "linkedAccountId"),
    };

    return input;
}
