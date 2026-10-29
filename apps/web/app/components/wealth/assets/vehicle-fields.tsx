import type { VehicleDetails } from "@repo/database/wealth/types";

import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField, NumberField } from "../forms/number-field";
import { OptionalFields } from "../forms/optional-fields";
import { SelectField } from "../forms/select-field";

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
                <NumberField
                    grouped={false}
                    name="modelYear"
                    label="Model year"
                    min={1885}
                    max={2100}
                    decimals={0}
                    placeholder="e.g. 2024"
                    defaultValue={value?.modelYear ?? ""}
                    help="The year used by the manufacturer to identify this model. It can differ from the year the vehicle was built."
                />
                <NumberField
                    grouped={false}
                    name="buildYear"
                    label="Build year"
                    min={1885}
                    max={2100}
                    decimals={0}
                    defaultValue={value?.buildYear ?? ""}
                    help="The year the vehicle was manufactured, usually shown on its build plate. Leave blank if you’re unsure."
                />
            </FormGrid>
        </>
    );
}

export function VehicleAdditionalFields({ value }: { value?: VehicleDetails }) {
    return (
        <OptionalFields title="Registration & vehicle details">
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
                <NumberField
                    name="averageAnnualKms"
                    label="Average kilometres per year"
                    min={0}
                    max={1_000_000}
                    decimals={0}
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
