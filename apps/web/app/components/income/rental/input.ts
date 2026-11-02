import { rentalInputSchema } from "@repo/database/income/schemas";

import type { RentalInput } from "@/lib/income/types";
import { parseMoney } from "@/lib/maskito";

import { schemaErrors } from "../../wealth/forms/schema-errors";
import { fieldText } from "../../wealth/forms/values";
import { optionalText } from "../shared/values";

export function readRental(form: FormData): RentalInput {
    return {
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
    };
}

export function validateRental(form: FormData) {
    return schemaErrors(rentalInputSchema, readRental(form));
}
