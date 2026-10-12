import * as internal from "@repo/database/income/schemas";
import * as identifiers from "@repo/database/records/wire/income";
import { wireSchema } from "@repo/database/records/wire/schema";

export {
    incomeReceiptQuerySchema,
    incomeStateQuerySchema,
} from "@repo/database/income/schemas";
export const employerInputSchema = wireSchema(
    internal.employerInputSchema,
    identifiers.privateEmployerInput,
    identifiers.publicEmployerInput,
);
export const employmentInputSchema = wireSchema(
    internal.employmentInputSchema,
    identifiers.privateEmploymentInput,
    identifiers.publicEmploymentInput,
);
export const rentalInputSchema = wireSchema(
    internal.rentalInputSchema,
    identifiers.privateRentalInput,
    identifiers.publicRentalInput,
);
export const targetSchema = wireSchema(
    internal.targetSchema,
    identifiers.privateIncomeTarget,
    identifiers.publicIncomeTarget,
);
export const sourceSchema = wireSchema(
    internal.sourceSchema,
    identifiers.privateIncomeSource,
    identifiers.publicIncomeSource,
);
export const ruleInputSchema = wireSchema(
    internal.ruleInputSchema,
    identifiers.privateIncomeRuleInput,
    identifiers.publicIncomeRuleInput,
);
export const incomeCommandSchema = wireSchema(
    internal.incomeCommandSchema,
    identifiers.privateIncomeCommand,
    identifiers.publicIncomeCommand,
);
export const incomeStateSchema = wireSchema(
    internal.incomeStateSchema,
    identifiers.privateIncomeState,
    identifiers.publicIncomeState,
);
export const incomeReceiptsSchema = wireSchema(
    internal.incomeReceiptsSchema,
    identifiers.privateIncomeReceipts,
    identifiers.publicIncomeReceipts,
);
