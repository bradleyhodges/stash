"use client";

import type {
    Asset,
    AssetInput,
    AssetKind,
    PropertyDetails,
    VehicleDetails,
} from "@repo/database/wealth/types";
import {
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    MoneyField,
    OptionalFields,
    SelectField,
} from "./form";

const textOrNull = (form: FormData, key: string) =>
    fieldText(form, key) || null;
const numberOrNull = (form: FormData, key: string) =>
    fieldText(form, key) ? fieldNumber(form, key) : null;

/** Blank optional fields clear a value, while zero remains a recorded value. */
export function readAssetDetails(
    form: FormData,
    kind: AssetKind,
): Pick<AssetInput, "vehicle" | "property"> {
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
}

/** Identifying details stay visible; registration and usage are optional secondary tasks. */
export function VehicleIdentityFields({ value }: { value?: VehicleDetails }) {
    return (
        <>
            <FormGrid>
                <Field
                    name="make"
                    label="Make"
                    placeholder="e.g. Kia"
                    defaultValue={value?.make ?? ""}
                    maxLength={100}
                    autoComplete="off"
                />
                <Field
                    name="model"
                    label="Model / variant"
                    placeholder="e.g. Cerato GT"
                    defaultValue={value?.model ?? ""}
                    maxLength={160}
                    autoComplete="off"
                />
            </FormGrid>
            <FormGrid>
                <Field
                    name="modelYear"
                    label="Model year"
                    type="number"
                    min={1885}
                    max={2100}
                    step={1}
                    placeholder="e.g. 2024"
                    defaultValue={value?.modelYear ?? ""}
                    help="The year used by the manufacturer to identify this model. It can differ from the year the vehicle was built."
                />
                <Field
                    name="buildYear"
                    label="Build year"
                    type="number"
                    min={1885}
                    max={2100}
                    step={1}
                    defaultValue={value?.buildYear ?? ""}
                    help="The year the vehicle was manufactured, usually shown on its build plate. Leave blank if you’re unsure."
                />
            </FormGrid>
        </>
    );
}

export function VehicleAdditionalFields({ value }: { value?: VehicleDetails }) {
    return (
        <OptionalFields
            title="Registration & vehicle details"
            description="Number plate, VIN, condition, kilometres and accessories."
        >
            <FormGrid>
                <Field
                    name="registrationNumber"
                    label="Registration number"
                    maxLength={32}
                    defaultValue={value?.registrationNumber ?? ""}
                    autoComplete="off"
                />
                <Field
                    name="registrationState"
                    label="Registration state / region"
                    maxLength={80}
                    placeholder="e.g. WA"
                    defaultValue={value?.registrationState ?? ""}
                />
            </FormGrid>
            <Field
                name="vin"
                label="VIN / chassis number"
                maxLength={32}
                defaultValue={value?.vin ?? ""}
                autoComplete="off"
                help="Copy the identifier from the vehicle or its registration papers. Modern VINs have 17 characters; older chassis numbers may be shorter."
            />
            <FormGrid>
                <Field
                    name="colour"
                    label="Colour"
                    maxLength={80}
                    defaultValue={value?.colour ?? ""}
                />
                <SelectField
                    name="condition"
                    label="Condition"
                    defaultValue={value?.condition ?? ""}
                    help="Your own assessment on a 1–10 scale: 1 means very poor condition, and 10 means pristine, as new. This does not automatically change the recorded value."
                >
                    <option value="">Not recorded</option>
                    {Array.from({ length: 10 }, (_, i) => i + 1).map(
                        (score) => (
                            <option key={score} value={score}>
                                {score}
                                {score === 1
                                    ? " — Very poor"
                                    : score === 10
                                      ? " — Pristine, as new"
                                      : ""}
                            </option>
                        ),
                    )}
                </SelectField>
            </FormGrid>
            <FormGrid>
                <Field
                    name="averageAnnualKms"
                    label="Average kilometres per year"
                    type="number"
                    min={0}
                    max={1_000_000}
                    step={1}
                    defaultValue={value?.averageAnnualKms ?? ""}
                    hint="Estimated annual travel, not the current odometer reading."
                />
                <Field
                    name="garagingState"
                    label="Garaging state / region"
                    maxLength={80}
                    placeholder="e.g. WA"
                    defaultValue={value?.garagingState ?? ""}
                    hint="Where the vehicle is usually kept."
                />
            </FormGrid>
            <MoneyField
                name="addedValueAccessories"
                label="Accessories value"
                defaultValue={value?.addedValueAccessories ?? ""}
                required={false}
                help="An optional record of the value of fitted accessories, in the vehicle’s currency. Include them in the total current value if appropriate; Stash does not add this amount again."
            />
        </OptionalFields>
    );
}

export function PropertyAddressFields({ value }: { value?: PropertyDetails }) {
    return (
        <>
            <Field
                name="addressLine1"
                label="Street address"
                maxLength={240}
                defaultValue={value?.addressLine1 ?? ""}
                autoComplete="address-line1"
            />
            <Field
                name="addressLine2"
                label="Address line 2"
                maxLength={240}
                defaultValue={value?.addressLine2 ?? ""}
                autoComplete="address-line2"
            />
            <Field
                name="addressCity"
                label="Suburb / city"
                maxLength={120}
                defaultValue={value?.addressCity ?? ""}
                autoComplete="address-level2"
            />
            <FormGrid>
                <Field
                    name="addressState"
                    label="State / region"
                    maxLength={80}
                    defaultValue={value?.addressState ?? ""}
                    autoComplete="address-level1"
                />
                <Field
                    name="addressPostcode"
                    label="Postcode"
                    maxLength={20}
                    defaultValue={value?.addressPostcode ?? ""}
                    autoComplete="postal-code"
                />
            </FormGrid>
        </>
    );
}

export function PropertyAdditionalFields({
    value,
}: {
    value?: PropertyDetails;
}) {
    return (
        <OptionalFields
            title="Occupancy & property reference"
            description="Your move dates and an optional realestate.com.au property ID."
        >
            <FormGrid>
                <Field
                    name="moveInDate"
                    label="Move-in date"
                    type="date"
                    defaultValue={value?.moveInDate ?? ""}
                />
                <Field
                    name="moveOutDate"
                    label="Move-out date"
                    type="date"
                    defaultValue={value?.moveOutDate ?? ""}
                />
            </FormGrid>
            <p className="text-kumo-subtle text-xs">
                These dates record your own occupancy. Configure tenants and
                rental income in Income.
            </p>
            <Field
                name="realestatePropertyId"
                label="realestate.com.au property ID"
                maxLength={100}
                defaultValue={value?.realestatePropertyId ?? ""}
                help="Optional reference for this property. Saving it does not enable automatic price estimates; use Record a valuation to update its value."
            />
        </OptionalFields>
    );
}

/** Recognisable identity in the list without exposing VINs or lengthy optional details. */
export function assetIdentity(asset: Asset): string | null {
    if (asset.kind === "vehicle" && asset.vehicle) {
        const v = asset.vehicle;
        return (
            [
                [v.modelYear ?? v.buildYear, v.make, v.model]
                    .filter(Boolean)
                    .join(" "),
                [v.registrationNumber, v.registrationState]
                    .filter(Boolean)
                    .join(" "),
            ]
                .filter(Boolean)
                .join(" · ") || null
        );
    }
    if (asset.kind === "property" && asset.property) {
        const p = asset.property;
        return (
            [
                p.addressLine1,
                p.addressLine2,
                p.addressCity,
                [p.addressState, p.addressPostcode].filter(Boolean).join(" "),
            ]
                .filter(Boolean)
                .join(", ") || null
        );
    }
    return null;
}
