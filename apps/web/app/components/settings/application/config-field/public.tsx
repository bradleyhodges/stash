import {
    holidayLocations,
    holidayRegions,
} from "@repo/database/instance-config/location";
import type {
    InstanceConfig,
    InstanceConfigKey,
} from "@repo/database/instance-config/schema";
import type { ReactElement } from "react";
import { Field } from "../../../wealth/forms/field";
import { NumberField } from "../../../wealth/forms/number-field";
import {
    SelectField,
    TimezoneSelectField,
} from "../../../wealth/forms/select-field";
import { ToggleRow } from "../../shared/toggle-row";
import type { ConfigFieldDefinition } from "../config-sections";
import { CurrencyField } from "./currency";
import type { ConfigFieldCommonProps } from "./index";
import { StashProductKeyField } from "./stash-product-key";

interface PublicConfigFieldProps {
    common: ConfigFieldCommonProps;
    definition: ConfigFieldDefinition;
    value: string | number | boolean;
    country: InstanceConfig["country"];
    required: boolean;
    onChange: (value: string | number | boolean) => void;
}

/** Select the control and value conversion for a public setting. */
export const PublicConfigField = ({
    definition,
    common,
    value,
    country,
    required,
    onChange,
}: PublicConfigFieldProps): ReactElement => {
    const { kind, advanced = false } = definition;
    const inputProps = { ...common, required, advanced };

    // A picker can report a pending choice after its setting becomes read-only
    /**
     * Applies a picker selection only while the setting is editable.
     *
     * @param next - The value reported by the picker.
     */
    const changeSelection = (next: string): void => {
        if (!common.disabled) onChange(next);
    };

    switch (kind) {
        case "toggle":
            return (
                <ToggleRow
                    containerClassName={common.containerClassName}
                    label={common.label}
                    description={common.hint ?? "Applies to this installation."}
                    checked={value === true}
                    onChange={onChange}
                    disabled={common.disabled}
                    orientation={common.orientation}
                    required={required}
                    advanced={advanced}
                />
            );
        case "country":
        case "region":
            return (
                <HolidayLocationField
                    kind={kind}
                    common={common}
                    country={country}
                    value={value}
                    onChange={onChange}
                />
            );
        case "select":
            return (
                <SelectField
                    {...inputProps}
                    className="dark:text-foreground"
                    value={String(value)}
                    onValueChange={onChange}
                >
                    {definition.options?.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </SelectField>
            );
        case "timezone":
            return (
                <TimezoneSelectField
                    {...inputProps}
                    className="dark:text-foreground"
                    value={String(value)}
                    onValueChange={changeSelection}
                />
            );
        case "currency":
            return (
                <CurrencyField
                    common={common}
                    value={String(value)}
                    onChange={changeSelection}
                    required={required}
                    advanced={advanced}
                />
            );
        case "stashProductKey":
            return (
                <StashProductKeyField
                    {...inputProps}
                    type="text"
                    value={String(value)}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder="eg. XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
                    className="placeholder:normal-case!"
                />
            );
        case "number":
            return (
                <NumberField
                    {...inputProps}
                    decimals={0}
                    min={definition.min}
                    max={definition.max}
                    value={typeof value === "number" ? value : String(value)}
                    onInput={(event) => {
                        const text = event.currentTarget.value.replaceAll(
                            ",",
                            "",
                        );
                        onChange(text === "" ? "" : Number(text));
                    }}
                    className="max-w-24"
                />
            );
        default:
            return (
                <Field
                    {...inputProps}
                    type={kind === "email" || kind === "url" ? kind : "text"}
                    value={String(value)}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder={definition.placeholder}
                    pattern={resolverPattern(definition.key)}
                />
            );
    }
};

/** Render the available national or regional holidays for the draft country. */
const HolidayLocationField = ({
    kind,
    country,
    common,
    value,
    onChange,
}: Pick<PublicConfigFieldProps, "country" | "common" | "value" | "onChange"> & {
    kind: "country" | "region";
}): ReactElement => {
    const regional = kind === "region";
    const options = regional ? holidayRegions(country) : holidayLocations;

    return (
        <SelectField
            {...common}
            value={String(value)}
            disabled={common.disabled || (regional && !country)}
            onValueChange={onChange}
        >
            <option value="">
                {regional ? "National holidays only" : "Choose country"}
            </option>

            {options.map((option) => (
                <option key={option.code} value={option.code}>
                    {option.name}
                </option>
            ))}
        </SelectField>
    );
};

/**
 * Selects the existing address constraint for a custom DNS resolver.
 *
 * @param key - The configuration field being rendered.
 *
 * @returns The field pattern when the setting is a custom resolver address.
 */
const resolverPattern = (key: InstanceConfigKey): string | undefined => {
    switch (key) {
        case "network_custom_dns_resolver_ipv4_primary":
        case "network_custom_dns_resolver_ipv4_secondary":
            return "^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?).){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$";
        case "network_custom_dns_resolver_ipv6_primary":
        case "network_custom_dns_resolver_ipv6_secondary":
            return "^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]).){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]).){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$";
        default:
            return undefined;
    }
};
