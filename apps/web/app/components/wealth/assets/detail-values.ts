import type { AssetInput, AssetKind } from "@repo/shared/wealth/types";
import { fieldNumber, fieldText } from "../forms/values";

/** Blank optional fields clear a value, while zero remains a recorded value. */
export const readAssetDetails = (
    form: FormData,
    kind: AssetKind,
): Pick<AssetInput, "vehicle" | "property" | "other"> => {
    if (kind === "other" && form.has("otherType")) {
        const type = fieldText(form, "otherType") as NonNullable<
            AssetInput["other"]
        >["type"];

        return {
            other: {
                type,
                quantityGrams:
                    type === "other"
                        ? null
                        : fieldNumber(form, "quantityGrams"),
            },
        };
    }
    if (kind === "vehicle")
        return {
            vehicle: {
                make: textOrNull(form, "make"),
                model: textOrNull(form, "model"),
                modelYear: numberOrNull(form, "modelYear"),
                buildYear: numberOrNull(form, "buildYear"),
                colour: textOrNull(form, "colour"),
                vin: textOrNull(form, "vin"),
                registrationNumber: textOrNull(form, "registrationNumber"),
                registrationState: textOrNull(form, "registrationState"),
                garagingState: textOrNull(form, "garagingState"),
                averageAnnualKms: numberOrNull(form, "averageAnnualKms"),
                addedValueAccessories: numberOrNull(
                    form,
                    "addedValueAccessories",
                ),
                condition: numberOrNull(form, "condition"),
                // An unavailable options request must never clear existing budget links.
                ...Object.fromEntries(
                    [
                        "registrationBudgetId",
                        "insuranceBudgetId",
                        "servicingBudgetId",
                    ]
                        .filter((key) => form.has(key))
                        .map((key) => [key, textOrNull(form, key)]),
                ),
            },
        };
    if (kind === "property")
        return {
            property: {
                countryCode: textOrNull(form, "countryCode"),
                automaticValuation: form.get("automaticValuation") === "true",
                addressLine1: textOrNull(form, "addressLine1"),
                addressLine2: textOrNull(form, "addressLine2"),
                addressCity: textOrNull(form, "addressCity"),
                addressState: textOrNull(form, "addressState"),
                addressPostcode: textOrNull(form, "addressPostcode"),
                moveInDate: textOrNull(form, "moveInDate"),
                moveOutDate: textOrNull(form, "moveOutDate"),
                realestatePropertyId: textOrNull(form, "realestatePropertyId"),
            },
        };

    return {};
};

const textOrNull = (form: FormData, key: string) =>
    fieldText(form, key) || null;

const numberOrNull = (form: FormData, key: string) =>
    fieldText(form, key) ? fieldNumber(form, key) : null;
