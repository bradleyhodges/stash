import type { Frequency, LiabilityInput } from "@/lib/wealth/types";
import { fieldNumber, fieldText } from "./values";

export function readLoan(
    form: FormData,
    currency: string,
    linkedAccountId: string | null = null,
): LiabilityInput {
    return {
        name: fieldText(form, "loanName"),
        type: fieldText(form, "loanType") as LiabilityInput["type"],
        currency,
        startBalance: fieldNumber(form, "startBalance"),
        currentBalance: fieldNumber(form, "balance"),
        interestRate: fieldNumber(form, "interestRate"),
        minimumPayment: fieldNumber(form, "payment"),
        nextPaymentDate: fieldText(form, "nextPaymentDate") || null,
        startDate: fieldText(form, "startDate") || null,
        endDate: fieldText(form, "endDate") || null,
        repaymentType: (fieldText(form, "repaymentType") ||
            null) as LiabilityInput["repaymentType"],
        rateType: (fieldText(form, "rateType") ||
            null) as LiabilityInput["rateType"],
        syncedFields: JSON.parse(
            fieldText(form, "syncedFields") || "[]",
        ) as LiabilityInput["syncedFields"],
        frequency: fieldText(form, "frequency") as Frequency,
        linkedAccountId,
        balanceSource:
            fieldText(form, "balanceSource") === "bank" ? "bank" : "manual",
    };
}
