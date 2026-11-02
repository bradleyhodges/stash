"use client";

import { useState } from "react";

import { useInstanceIdentity } from "@/app/context/instance-config";

import { Field } from "./field";

/** Keep the record or creation currency fixed for the lifetime of an editing session. */
export const CurrencyField = ({
    value,
    hint,
}: {
    value?: string;
    hint?: string;
}) => {
    const { currency } = useInstanceIdentity();
    const [initialCurrency] = useState(value ?? currency);

    return (
        <Field
            name="currency"
            label="Currency"
            defaultValue={initialCurrency}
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
            help="Use the currency of the account or asset, such as AUD, NZD or USD. Reports total the selected reporting currency and keep other currencies separate. Amounts are not converted."
        />
    );
};
