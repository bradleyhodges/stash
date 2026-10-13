import { availableLoanFields } from "@repo/database/wealth/loan-terms";
import {
    type BankLoanTerms,
    type Liability,
    LOAN_SYNCED_FIELDS,
    type LoanSyncedField,
} from "./types";

export type LoanFormValues = Record<LoanSyncedField | "frequency", string>;
export interface LoanFormState {
    accountId: string | null;
    terms: BankLoanTerms | null;
    values: LoanFormValues;
    syncedFields: LoanSyncedField[];
    manualFields: LoanSyncedField[];
}

export function createLoanForm(loan?: Liability): LoanFormState {
    return {
        accountId: loan?.linkedAccountId ?? null,
        terms: loan?.bankLoanTerms ?? null,
        values: {
            interestRate: String(loan?.interestRate ?? 0),
            startBalance: String(loan?.startBalance ?? ""),
            minimumPayment: String(loan?.minimumPayment ?? 0),
            frequency: loan?.frequency ?? "month",
            startDate: loan?.startDate ?? "",
            endDate: loan?.endDate ?? "",
            repaymentType: loan?.repaymentType ?? "",
            rateType: loan?.rateType ?? "",
        },
        syncedFields: loan?.syncedFields ?? [],
        manualFields: loan
            ? LOAN_SYNCED_FIELDS.filter(
                  (field) => !loan.syncedFields?.includes(field),
              )
            : [],
    };
}

export function loanFormValues(state: LoanFormState): LoanFormValues {
    const values = { ...state.values };
    for (const field of availableLoanFields(state.terms)) {
        if (!state.syncedFields.includes(field)) continue;
        values[field] = String(state.terms?.[field] ?? values[field]);
        if (field === "minimumPayment")
            values.frequency = state.terms?.frequency ?? values.frequency;
    }
    return values;
}

/** Preserve effective values on unlink and keep explicit manual overrides across account changes. */
export function linkLoanForm(
    state: LoanFormState,
    accountId: string | null,
    terms: BankLoanTerms | null,
): LoanFormState {
    const fields = availableLoanFields(terms);
    return {
        ...state,
        accountId,
        terms,
        values: loanFormValues(state),
        syncedFields: !accountId
            ? []
            : accountId === state.accountId
              ? state.syncedFields
              : fields.filter((field) => !state.manualFields.includes(field)),
    };
}

export function toggleLoanSync(
    state: LoanFormState,
    field: LoanSyncedField,
): LoanFormState {
    const locked = state.syncedFields.includes(field);
    if (!locked && !availableLoanFields(state.terms).includes(field))
        return state;
    return {
        ...state,
        values: loanFormValues(state),
        syncedFields: locked
            ? state.syncedFields.filter((item) => item !== field)
            : [...state.syncedFields, field],
        manualFields: locked
            ? [...new Set([...state.manualFields, field])]
            : state.manualFields.filter((item) => item !== field),
    };
}

export function updateLoanField(
    state: LoanFormState,
    field: keyof LoanFormValues,
    value: string,
): LoanFormState {
    return { ...state, values: { ...state.values, [field]: value } };
}
