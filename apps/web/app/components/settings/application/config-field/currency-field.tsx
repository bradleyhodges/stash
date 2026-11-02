import currencyData from "currency-codes-ts";

import { SelectField } from "../../../wealth/forms/select-field";
import type { ConfigFieldDefinition } from "../config-sections";
import type { ConfigFieldCommonProps, ConfigFieldProps } from "./index";

const CURRENCIES = currencyData.data
    ?.filter((code) => !code.countries[0]?.startsWith("Zz"))
    ?.sort((a, b) => a.code?.toString().localeCompare(b.code?.toString()))
    .map((code) => ({
        code: code.code?.toString(),
        name: code.currency,
    }));

export const CurrencyField = ({
    itemKey,
    common,
    value,
    onChange,
    required,
    advanced = false,
}: {
    itemKey: ConfigFieldDefinition["key"];
    common: ConfigFieldCommonProps;
    value: string;
    onChange: ConfigFieldProps["onChange"];
    required?: boolean;
    advanced?: boolean;
}) => {
    const key = itemKey;

    return (
        <SelectField
            {...common}
            className="**:data-[slot='selected-item']:gap-2 **:data-[slot='separator']:inline-block dark:text-foreground"
            value={String(value)}
            onValueChange={(next) => onChange(key, next)}
            required={required}
            advanced={advanced}
        >
            {CURRENCIES.map((currency) => (
                <option key={currency.code} value={currency.code}>
                    <div
                        className="flex items-center gap-4"
                        data-slot="selected-item"
                    >
                        <span
                            data-slot="currency-code"
                            className="order-1 w-7 text-gray-500"
                        >
                            {currency.code}
                        </span>
                        <span
                            data-slot="separator"
                            className="order-2 hidden size-1 rounded-full bg-gray-400/80"
                        />
                        <span
                            data-slot="currency-name"
                            className="order-3 font-medium"
                        >
                            {currency.name}
                        </span>
                    </div>
                </option>
            ))}
        </SelectField>
    );
};
