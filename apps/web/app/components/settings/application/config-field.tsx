import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    configEnvironmentName,
    type InstanceConfig,
    type InstanceConfigKey,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { Field } from "../../wealth/forms/field";
import { NumberField } from "../../wealth/forms/number-field";
import {
    SelectField,
    TimezoneSelectField,
} from "../../wealth/forms/select-field";
import { ToggleRow } from "../shared/toggle-row";
import type { ConfigFieldDefinition } from "./config-sections";

export interface ConfigFieldProps {
    definition: ConfigFieldDefinition;
    state: InstanceConfigState;
    draft: Partial<InstanceConfig>;
    busy: boolean;
    encryptionReady: boolean;
    onChange: (
        key: InstanceConfigKey,
        value: string | number | boolean | undefined,
    ) => void;
    orientation?: "vertical" | "horizontal";
}

export function ConfigField({
    definition,
    state,
    draft,
    busy,
    encryptionReady,
    onChange,
    orientation = "vertical",
}: ConfigFieldProps) {
    const { key, label, kind, hint } = definition;
    const overridden = state.overrides[key];
    const disabled = busy || overridden;
    const description = overridden
        ? `Managed by ${configEnvironmentName(key)} on the server.`
        : hint;
    if (kind === "required")
        return (
            <RequiredConfigField
                label={label}
                hint={hint}
                orientation={orientation}
            />
        );

    if (isSecretConfigKey(key)) {
        const removing = draft[key] === "";

        return (
            <Field
                label={label}
                name={key}
                type="password"
                autoComplete="new-password"
                hintClassName="break-words [overflow-wrap:anywhere]"
                orientation={orientation}
                value={draft[key] ?? ""}
                onChange={(event) =>
                    onChange(key, event.target.value || undefined)
                }
                disabled={disabled || removing || !encryptionReady}
                hint={
                    !encryptionReady
                        ? "Configure STASH_ENCRYPTION_KEY on the server before saving credentials."
                        : [
                              description,
                              removing
                                  ? "Will be removed when you save."
                                  : state.secrets[key].configured
                                    ? "Configured. Leave blank to keep the saved value."
                                    : "Not configured.",
                          ]
                              .filter(Boolean)
                              .join(" ")
                }
                controlFooter={
                    state.secrets[key].saved &&
                    !overridden && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                                onChange(key, removing ? undefined : "")
                            }
                        >
                            {removing ? `Keep ${label}` : `Remove ${label}`}
                        </Button>
                    )
                }
            />
        );
    }

    const value = draft[key] ?? state.values[key];

    if (kind === "toggle")
        return (
            <ToggleRow
                label={label}
                description={description ?? "Applies to this installation."}
                checked={value === true}
                onChange={(next) => onChange(key, next)}
                disabled={disabled}
                orientation={orientation}
            />
        );

    const common = {
        label,
        name: key,
        disabled,
        hint: description,
        orientation,
        hintClassName: "break-words [overflow-wrap:anywhere]",
    };

    if (kind === "select")
        return (
            <SelectField
                {...common}
                className="dark:text-foreground"
                value={String(value)}
                onValueChange={(next) => onChange(key, next)}
            >
                {definition.options?.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </SelectField>
        );

    if (kind === "timezone")
        return (
            <TimezoneSelectField
                {...common}
                className="dark:text-foreground"
                value={String(value)}
                onValueChange={(next) => {
                    if (!disabled) onChange(key, next);
                }}
            />
        );

    if (kind === "currency")
        return (
            <SelectField
                {...common}
                className="dark:text-foreground"
                value={String(value)}
                onValueChange={(next) => onChange(key, next)}
            >
                {Intl.supportedValuesOf("currency").map((currency) => (
                    <option key={currency} value={currency}>
                        {currency}
                    </option>
                ))}
            </SelectField>
        );

    if (kind === "number")
        return (
            <NumberField
                {...common}
                required
                decimals={0}
                min={definition.min}
                max={definition.max}
                value={typeof value === "number" ? value : String(value)}
                onInput={(event) => {
                    const text = event.currentTarget.value.replaceAll(",", "");
                    onChange(key, text === "" ? "" : Number(text));
                }}
            />
        );

    return (
        <Field
            {...common}
            required={key === "instance_name"}
            hintClassName="break-words [overflow-wrap:anywhere]"
            type={kind === "email" || kind === "url" ? kind : "text"}
            value={String(value)}
            onChange={(event) => onChange(key, event.target.value)}
        />
    );
}

function RequiredConfigField({
    label,
    hint,
    orientation,
}: Pick<ConfigFieldDefinition, "label" | "hint"> &
    Pick<ConfigFieldProps, "orientation">) {
    const Comp = orientation === "horizontal" ? "li" : "div";
    return (
        <Comp
            className={cn(
                "min-w-0 space-y-1 sm:col-span-2",
                orientation === "horizontal" && "py-6",
            )}
        >
            <p className="font-medium text-sm">{label} · Required</p>
            <p className="text-kumo-subtle text-sm">{hint}</p>
        </Comp>
    );
}
