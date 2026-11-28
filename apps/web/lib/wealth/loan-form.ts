import {
    DEFAULT_CREDIT_MINIMUM_FLOOR,
    DEFAULT_CREDIT_MINIMUM_PERCENTAGE,
} from "@repo/database/wealth/credit-card-minimum";
import { availableLoanFields } from "@repo/database/wealth/loan-terms";

import {
    type BankLoanTerms,
    type Liability,
    type LiabilityKind,
    LOAN_SYNCED_FIELDS,
    type LoanSyncedField,
} from "./types";

export type LoanFormValues = Record<
    | LoanSyncedField
    | "frequency"
    | "loanName"
    | "loanType"
    | "nextPaymentDate"
    | "creditMinimumPercentage"
    | "creditMinimumFloor",
    string
>;
type ManualField = Exclude<keyof LoanFormValues, "frequency">;
interface LoanDefaults {
    loanName?: string;
    loanType?: LiabilityKind;
}
export interface LoanFormState {
    accountId: string | null;
    terms: BankLoanTerms | null;
    values: LoanFormValues;
    syncedFields: LoanSyncedField[];
    manualFields: ManualField[];
}

export function createLoanForm(
    loan?: Liability,
    defaults: LoanDefaults = {},
): LoanFormState {
    return {
        accountId: loan?.linkedAccountId ?? null,
        terms: loan?.bankLoanTerms ?? null,
        values: {
            loanName: loan?.name ?? defaults.loanName ?? "",
            loanType: loan?.type ?? defaults.loanType ?? "personal",
            nextPaymentDate: loan?.nextPaymentDate ?? "",
            interestRate: String(loan?.interestRate ?? ""),
            startBalance: String(loan?.startBalance ?? ""),
            minimumPayment: String(loan?.minimumPayment ?? ""),
            creditMinimumPercentage: String(
                loan?.creditMinimumPercentage ??
                    DEFAULT_CREDIT_MINIMUM_PERCENTAGE,
            ),
            creditMinimumFloor:
                loan?.creditMinimumPercentage != null
                    ? String(loan.creditMinimumFloor ?? "")
                    : String(DEFAULT_CREDIT_MINIMUM_FLOOR),
            frequency: loan?.frequency ?? "month",
            startDate: loan?.startDate ?? "",
            endDate: loan?.endDate ?? "",
            repaymentType: loan?.repaymentType ?? "",
            rateType: loan?.rateType ?? "",
        },
        syncedFields: loan?.syncedFields ?? [],
        manualFields: loan
            ? [
                  ...LOAN_SYNCED_FIELDS.filter(
                      (field) => !loan.syncedFields?.includes(field),
                  ),
                  "loanName",
                  "loanType",
                  "nextPaymentDate",
                  "creditMinimumPercentage",
                  "creditMinimumFloor",
              ]
            : [],
    };
}

export function loanFormValues(state: LoanFormState): LoanFormValues {
    const values = { ...state.values };
    if (
        !state.manualFields.includes("nextPaymentDate") &&
        state.terms?.nextPaymentDate
    )
        values.nextPaymentDate = state.terms.nextPaymentDate;
    for (const field of availableLoanFields(state.terms)) {
        if (values.loanType === "credit" && field === "minimumPayment")
            continue;
        // Loan providers expose at most seven synchronised fields.
        // react-doctor-disable-next-line js-set-map-lookups
        if (!state.syncedFields.includes(field)) continue;
        values[field] = String(state.terms?.[field] ?? values[field]);
        if (field === "minimumPayment")
            values.frequency = state.terms?.frequency ?? values.frequency;
    }
    if (values.loanType === "credit") values.frequency = "month";

    return values;
}

/** Preserve effective values on unlink and keep explicit manual overrides across account changes. */
export function linkLoanForm(
    state: LoanFormState,
    accountId: string | null,
    terms: BankLoanTerms | null,
    defaults: LoanDefaults = {},
): LoanFormState {
    const fields = availableLoanFields(terms);
    const values = loanFormValues(state);
    if (accountId && accountId !== state.accountId) {
        const empty = createLoanForm(undefined, defaults).values;
        for (const field of Object.keys(values) as (keyof LoanFormValues)[]) {
            if (
                // The manual-field list is bounded by the form schema.
                // react-doctor-disable-next-line js-set-map-lookups
                !state.manualFields.includes(
                    field === "frequency" ? "minimumPayment" : field,
                )
            )
                values[field] = empty[field];
        }
    }
    if (
        accountId &&
        !state.manualFields.includes("loanName") &&
        defaults.loanName !== undefined
    )
        values.loanName = defaults.loanName;
    if (
        accountId &&
        !state.manualFields.includes("loanType") &&
        defaults.loanType !== undefined
    )
        values.loanType = defaults.loanType;

    return {
        ...state,
        accountId,
        terms,
        values,
        syncedFields: !accountId
            ? []
            : accountId === state.accountId
              ? [
                    ...new Set([
                        ...state.syncedFields,
                        ...fields.filter(
                            // react-doctor-disable-next-line js-set-map-lookups
                            (field) => !state.manualFields.includes(field),
                        ),
                    ]),
                ]
              : fields.filter(
                    // react-doctor-disable-next-line js-set-map-lookups
                    (field) => !state.manualFields.includes(field),
                ),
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
    const manualField = field === "frequency" ? "minimumPayment" : field;
    if (state.syncedFields.some((item) => item === manualField)) return state;
    const values = loanFormValues(state);
    if (state.values.loanType === "credit" && field !== "frequency")
        values.frequency = state.values.frequency;

    return {
        ...state,
        values: { ...values, [field]: value },
        manualFields: [...new Set([...state.manualFields, manualField])],
    };
}
