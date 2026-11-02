import type { PropertyDetails } from "@repo/database/wealth/types";

import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { OptionalFields } from "../forms/optional-fields";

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
        <OptionalFields title="Occupancy & property reference">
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
            <p className="text-sm text-kumo-subtle">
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
