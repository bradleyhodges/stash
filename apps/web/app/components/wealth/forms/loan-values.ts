import { creditCardMinimum } from "@repo/database/wealth/credit-card-minimum";
import type { Frequency, LiabilityInput } from "@/lib/wealth/types";
import { fieldNumber, fieldText } from "./values";

/**
 * Reads the repayment and tracking fields from the shared loan form into a liability
 * submission.
 *
 * @param form - The data submitted by the loan fields.
 * @param currency - The currency pinned to this editing session.
 * @param linkedAccountId - An explicit link supplied by the caller, if any.
 *
 * @returns The liability fields for downstream validation.
 */
export const readLoan = (
    form: FormData,
    currency: string,
    linkedAccountId: string | null = null,
): LiabilityInput => {
    const credit = fieldText(form, "loanType") === "credit";
    const percentage = credit
        ? fieldNumber(form, "creditMinimumPercentage")
        : null;
    const floor =
        credit && fieldText(form, "creditMinimumFloor")
            ? fieldNumber(form, "creditMinimumFloor")
            : null;
    const syncedFields = JSON.parse(
        fieldText(form, "syncedFields") || "[]",
    ) as NonNullable<LiabilityInput["syncedFields"]>;

    return {
        name: fieldText(form, "loanName"),
        type: fieldText(form, "loanType") as LiabilityInput["type"],
        currency,
        startBalance: fieldNumber(form, "startBalance"),
        currentBalance: fieldNumber(form, "balance"),
        interestRate: fieldNumber(form, "interestRate"),
        minimumPayment:
            percentage === null
                ? fieldNumber(form, "payment")
                : creditCardMinimum(
                      fieldNumber(form, "balance"),
                      percentage,
                      floor,
                  ),
        creditMinimumPercentage: percentage,
        creditMinimumFloor: floor,
        nextPaymentDate: fieldText(form, "nextPaymentDate") || null,
        startDate: fieldText(form, "startDate") || null,
        endDate: fieldText(form, "endDate") || null,
        repaymentType: (fieldText(form, "repaymentType") ||
            null) as LiabilityInput["repaymentType"],
        rateType: (fieldText(form, "rateType") ||
            null) as LiabilityInput["rateType"],
        syncedFields: credit
            ? syncedFields.filter((field) => field !== "minimumPayment")
            : syncedFields,
        frequency: credit
            ? "month"
            : (fieldText(form, "frequency") as Frequency),
        linkedAccountId,
        balanceSource:
            fieldText(form, "balanceSource") === "bank" ? "bank" : "manual",
    };
};
