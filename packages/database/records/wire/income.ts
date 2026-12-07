import type {
    Employer,
    EmployerInput,
    Employment,
    EmploymentInput,
    IncomeCommand,
    IncomeReceipts,
    IncomeResult,
    IncomeRule,
    IncomeRuleInput,
    IncomeSource,
    IncomeState,
    IncomeTarget,
    RentalIncome,
    RentalInput,
    StripeConnection,
} from "@repo/shared/income/types";
import {
    fromPublicId,
    type ResourceKind,
    toPublicId,
} from "@repo/shared/records/identifiers";

type ConvertId = (kind: ResourceKind, id: string) => string;

type IncomeIdentifiers = {
    employerInput(value: EmployerInput): EmployerInput;
    employer(value: Employer): Employer;
    employmentInput(value: EmploymentInput): EmploymentInput;
    employment(value: Employment): Employment;
    rentalInput(value: RentalInput): RentalInput;
    rental(value: RentalIncome): RentalIncome;
    target<T extends IncomeTarget>(value: T): T;
    source(value: IncomeSource): IncomeSource;
    ruleInput(value: IncomeRuleInput): IncomeRuleInput;
    rule(value: IncomeRule): IncomeRule;
    stripe(value: StripeConnection): StripeConnection;
    state(value: IncomeState): IncomeState;
    receipts(value: IncomeReceipts): IncomeReceipts;
    command(value: IncomeCommand): IncomeCommand;
};

/** Creates matching public and stored identifier transforms for income records. */
const incomeIdentifiers = (convert: ConvertId): IncomeIdentifiers => {
    const nullable = (kind: ResourceKind, id: string | null): string | null =>
        id === null ? null : convert(kind, id);

    const employerInput = (value: EmployerInput): EmployerInput => ({
        ...value,
        ...(value.id === undefined
            ? {}
            : { id: convert("employer", value.id) }),
    });
    const employer = (value: Employer): Employer => ({
        ...value,
        id: convert("employer", value.id),
    });
    const employmentInput = (value: EmploymentInput): EmploymentInput => ({
        ...value,
        employer: employerInput(value.employer),
        linkedAccountId: nullable("account", value.linkedAccountId),
    });

    const employment = (value: Employment): Employment => ({
        ...value,
        id: convert("employment", value.id),
        employerId: nullable("employer", value.employerId),
        employer: value.employer === null ? null : employer(value.employer),
        linkedAccountId: nullable("account", value.linkedAccountId),
    });
    const rentalInput = (value: RentalInput): RentalInput => ({
        ...value,
        propertyId: convert("property", value.propertyId),
        linkedAccountId: nullable("account", value.linkedAccountId),
    });
    const rental = (value: RentalIncome): RentalIncome => ({
        ...value,
        ...rentalInput(value),
        id: convert("rental", value.id),
    });
    const target = <T extends IncomeTarget>(value: T): T =>
        "id" in value ? { ...value, id: convert(value.type, value.id) } : value;

    /** Converts the provider-specific parts of a cached receipt identity. */
    const source = (value: IncomeSource): IncomeSource => ({
        ...value,
        connectionId: convert("connection", value.connectionId),
        transactionId: convert("txn", value.transactionId),
        ...(value.provider === "bank"
            ? { accountId: convert("account", value.accountId) }
            : {}),
    });
    const ruleInput = (value: IncomeRuleInput): IncomeRuleInput => ({
        ...value,
        connectionId: nullable("connection", value.connectionId),
        accountId: nullable(
            value.provider === "stripe" ? "connection" : "account",
            value.accountId,
        ),
        target: target(value.target),
    });
    const rule = (value: IncomeRule): IncomeRule => ({
        ...value,
        ...ruleInput(value),
        id: convert("income_rule", value.id),
    });
    const stripe = (value: StripeConnection): StripeConnection => ({
        ...value,
        id: convert("connection", value.id),
    });
    const account = (
        value: IncomeState["accounts"][number],
    ): IncomeState["accounts"][number] => ({
        ...value,
        id: convert("account", value.id),
        connectionId: convert("connection", value.connectionId),
    });
    const property = (
        value: IncomeState["properties"][number],
    ): IncomeState["properties"][number] => ({
        ...value,
        id: convert("property", value.id),
    });

    /** Converts both visible records and the reference lists used by closed editors. */
    const state = (value: IncomeState): IncomeState => ({
        ...value,
        employments: value.employments.map(employment),
        employers: value.employers.map(employer),
        rentals: value.rentals.map(rental),
        rules: value.rules.map(rule),
        accounts: value.accounts.map(account),
        properties: value.properties.map(property),
        stripeConnections: value.stripeConnections.map(stripe),
        references: {
            ...value.references,
            employments: value.references.employments.map(employment),
            employers: value.references.employers.map(employer),
            rentals: value.references.rentals.map(rental),
            accounts: value.references.accounts.map(account),
            properties: value.references.properties.map(property),
            stripeConnections: value.references.stripeConnections.map(stripe),
        },
    });

    const receipts = (value: IncomeReceipts): IncomeReceipts => ({
        ...value,
        receipts: value.receipts.map((receipt) => ({
            ...receipt,
            source: source(receipt.source),
            target: receipt.target === null ? null : target(receipt.target),
            matchingRuleIds: receipt.matchingRuleIds.map((id) =>
                convert("income_rule", id),
            ),
        })),
    });

    /** Converts only the identifiers carried by the command's action. */
    const command = (value: IncomeCommand): IncomeCommand => {
        switch (value.action) {
            case "employment.create":
                return {
                    ...value,
                    employment: employmentInput(value.employment),
                };
            case "employment.update":
                return {
                    ...value,
                    id: convert("employment", value.id),
                    employment: employmentInput(value.employment),
                };
            case "employment.archive":
                return { ...value, id: convert("employment", value.id) };
            case "rental.create":
                return { ...value, rental: rentalInput(value.rental) };
            case "rental.update":
                return {
                    ...value,
                    id: convert("rental", value.id),
                    rental: rentalInput(value.rental),
                };
            case "rental.archive":
                return { ...value, id: convert("rental", value.id) };
            case "rule.create":
                return { ...value, rule: ruleInput(value.rule) };
            case "rule.update":
                return {
                    ...value,
                    id: convert("income_rule", value.id),
                    rule: ruleInput(value.rule),
                };
            case "rule.archive":
                return { ...value, id: convert("income_rule", value.id) };
            case "receipt.assign":
                return {
                    ...value,
                    source: source(value.source),
                    target: target(value.target),
                };
            case "receipt.clear":
                return { ...value, source: source(value.source) };
            default:
                return value;
        }
    };

    return {
        employerInput,
        employer,
        employmentInput,
        employment,
        rentalInput,
        rental,
        target,
        source,
        ruleInput,
        rule,
        stripe,
        state,
        receipts,
        command,
    };
};

const publicIds = incomeIdentifiers(toPublicId);
const privateIds = incomeIdentifiers(fromPublicId);
export const publicEmployerInput = publicIds.employerInput;
export const privateEmployerInput = privateIds.employerInput;
export const publicEmployer = publicIds.employer;
export const privateEmployer = privateIds.employer;
export const publicEmploymentInput = publicIds.employmentInput;
export const privateEmploymentInput = privateIds.employmentInput;
export const publicEmployment = publicIds.employment;
export const privateEmployment = privateIds.employment;
export const publicRentalInput = publicIds.rentalInput;
export const privateRentalInput = privateIds.rentalInput;
export const publicRental = publicIds.rental;
export const privateRental = privateIds.rental;
export const publicIncomeTarget = publicIds.target;
export const privateIncomeTarget = privateIds.target;
export const publicIncomeSource = publicIds.source;
export const privateIncomeSource = privateIds.source;
export const publicIncomeRuleInput = publicIds.ruleInput;
export const privateIncomeRuleInput = privateIds.ruleInput;
export const publicIncomeRule = publicIds.rule;
export const privateIncomeRule = privateIds.rule;
export const publicStripeConnection = publicIds.stripe;
export const privateStripeConnection = privateIds.stripe;
export const publicIncomeState = publicIds.state;
export const privateIncomeState = privateIds.state;
export const publicIncomeReceipts = publicIds.receipts;
export const privateIncomeReceipts = privateIds.receipts;
export const publicIncomeCommand = publicIds.command;
export const privateIncomeCommand = privateIds.command;

/** Mutation IDs describe the changed resource; preference writes have no resource ID. */
export const publicIncomeResult = (
    command: IncomeCommand,
    result: IncomeResult,
): IncomeResult => {
    if (!result.id || command.action === "preference.weekStart")
        return { success: true };
    const kind = command.action.startsWith("employment.")
        ? "employment"
        : command.action.startsWith("rental.")
          ? "rental"
          : command.action.startsWith("rule.")
            ? "income_rule"
            : "txn";

    return { success: true, id: toPublicId(kind, result.id) };
};
