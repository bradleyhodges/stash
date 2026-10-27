"use client";

import { Field } from "./field";

export function CurrencyField({
    value = "AUD",
    hint,
}: {
    value?: string;
    hint?: string;
}) {
    return (
        <Field
            name="currency"
            label="Currency"
            defaultValue={value}
            pattern="[A-Z]{3}"
            maxLength={3}
            autoCapitalize="characters"
            onInput={(event) => {
                event.currentTarget.value = event.currentTarget.value
                    .toUpperCase()
                    .replace(/[^A-Z]/g, "");
            }}
            required
            hint={hint}
            help="Use the currency of the account or asset, such as AUD, USD or GBP. Stash keeps currencies separate; it does not silently convert a foreign balance into Australian dollars."
        />
    );
}
