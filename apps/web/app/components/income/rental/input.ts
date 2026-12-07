import { rentalInputSchema } from "@repo/shared/income/schemas";
import type { RentalInput } from "@/lib/income/types";
import { parseMoney } from "@/lib/maskito";
import { schemaErrors } from "../../wealth/forms/schema-errors";
import { fieldText } from "../../wealth/forms/values";
import { optionalText } from "../shared/values";

/**
 * Converts rental form fields to the shared command payload.
 *
 * @param form - The submitted rental agreement fields.
 *
 * @returns The payload with its payment tracking start defaulted to the next due date.
 */
export const readRental = (form: FormData): RentalInput => ({
    name: fieldText(form, "name"),
    propertyId: fieldText(form, "propertyId"),
    amount: parseMoney(fieldText(form, "amount")),
    currency: fieldText(form, "currency"),
    frequency: fieldText(form, "frequency") as RentalInput["frequency"],
    startDate: fieldText(form, "startDate"),
    endDate: optionalText(form, "endDate"),
    nextDue: fieldText(form, "nextDue"),
    paymentStartDate:
        fieldText(form, "paymentStartDate") || fieldText(form, "nextDue"),
    linkedAccountId: optionalText(form, "linkedAccountId"),
    paymentProvider: fieldText(
        form,
        "paymentProvider",
    ) as RentalInput["paymentProvider"],
});

/**
 * Normalizes the form's validation errors for the rental editor.
 *
 * @param form - The submitted rental agreement fields.
 *
 * @returns The shared schema's messages keyed by field path.
 */
export const validateRental = (form: FormData): Record<string, string> =>
    schemaErrors(rentalInputSchema, readRental(form));
