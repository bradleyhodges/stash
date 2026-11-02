import {
    holidayLocations,
    holidayRegions,
} from "@repo/database/instance-config/location";
import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    configEnvironmentName,
    type InstanceConfig,
    type InstanceConfigKey,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowBackUp, IconEraser } from "@tabler/icons-react";
import { Fragment } from "react";

import { Field } from "../../../wealth/forms/field";
import { NumberField } from "../../../wealth/forms/number-field";
import {
    SelectField,
    TimezoneSelectField,
} from "../../../wealth/forms/select-field";
import { ToggleRow } from "../../shared/toggle-row";
import { resolveConfigFieldState } from "../config-field-state";
import type { ConfigFieldDefinition } from "../config-sections";
import { CurrencyField } from "./currency-field";
import { StashProductKeyField } from "./stash-product-key-field";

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

export interface ConfigFieldCommonProps {
    label: string;
    name: ConfigFieldDefinition["key"];
    disabled: boolean;
    hint: string | undefined;
    orientation: "vertical" | "horizontal";
    hintClassName: string;
    containerClassName?: string;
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
    const containerClassName = definition.childOf
        ? "sm:data-[orientation=horizontal]:[&_[data-slot=field-layout]]:pl-6!"
        : undefined;
    const { hidden, required } = resolveConfigFieldState(
        definition,
        state,
        draft,
    );
    if (hidden) return null;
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
                containerClassName={containerClassName}
            />
        );

    if (isSecretConfigKey(key)) {
        const removing = draft[key] === "";

        return (
            <Field
                label={label}
                name={key}
                type="password"
                containerClassName={containerClassName}
                hintClassName="break-words [overflow-wrap:anywhere]"
                orientation={orientation}
                value={draft[key] ?? ""}
                onChange={(event) =>
                    onChange(key, event.target.value || undefined)
                }
                data-1p-ignore
                data-bwignore="true"
                autoCorrect="off"
                disabled={disabled || removing || !encryptionReady}
                required={required && !state.secrets[key].configured}
                hint={
                    !encryptionReady ? (
                        <Fragment key="encryption-hint">
                            Configure STASH_ENCRYPTION_KEY on the server before
                            saving credentials.
                        </Fragment>
                    ) : !overridden ? (
                        [
                            <Fragment key="description-hint">
                                {description}
                            </Fragment>,
                            removing ? (
                                <span
                                    key="removing-hint"
                                    className="mt-1 flex flex-row items-center gap-1.5 text-xs font-medium"
                                >
                                    <IconEraser
                                        stroke={2}
                                        className="-mt-px size-4"
                                    />
                                    <span>
                                        Configured value will be removed when
                                        you save.
                                    </span>
                                </span>
                            ) : state.secrets[key].configured ? undefined : (
                                <Fragment key="not-configured-hint">
                                    Not yet configured
                                </Fragment>
                            ),
                        ].filter(Boolean)
                    ) : (
                        description
                    )
                }
                className={cn(
                    "peer/input relative",
                    overridden
                        ? "pointer-not-allowed border-gray-400/80 bg-gray-200 placeholder:text-xs placeholder:text-gray-700!"
                        : state.secrets[key].saved &&
                              "placeholder:text-gray-400!",
                    state.secrets[key].saved &&
                        !overridden &&
                        cn(
                            "pr-15",
                            !removing &&
                                "not-placeholder-shown:pr-3.5! [&:not(:placeholder-shown)+div]:pointer-events-none! [&:not(:placeholder-shown)+div]:opacity-0!",
                        ),
                    removing &&
                        "border! border-gray-200 placeholder:text-gray-700! placeholder:italic!",
                )}
                data-removing={removing}
                placeholder={
                    overridden
                        ? `Managed by ${configEnvironmentName(key)} on the server.`
                        : state.secrets[key].configured && !removing
                          ? "Leave blank to keep the saved value."
                          : removing
                            ? "Delete existing value"
                            : (definition.placeholder ?? undefined)
                }
                endChildren={
                    state.secrets[key].saved &&
                    !overridden && (
                        <div
                            className="absolute top-0 right-0 z-20 h-9 w-11 border-l border-l-kumo-line transition-opacity duration-100 peer-data-[removing=true]/input:border-kumo-line/40!"
                            data-slot="end-children"
                        >
                            <Tooltip>
                                <TooltipTrigger
                                    delay={400}
                                    render={
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={busy}
                                            aria-label={
                                                removing
                                                    ? `Keep ${label}`
                                                    : `Remove ${label}`
                                            }
                                            onClick={() =>
                                                onChange(
                                                    key,
                                                    removing ? undefined : "",
                                                )
                                            }
                                            data-slot="end-children-button"
                                            className={cn(
                                                "group flex h-9 w-11 items-center justify-center rounded-l-none rounded-r-xl border-0 p-0 pr-1",
                                                removing &&
                                                    "bg-gray-200 text-gray-500 hover:text-black",
                                            )}
                                        />
                                    }
                                >
                                    {removing ? (
                                        <IconArrowBackUp
                                            stroke={2}
                                            className="size-5"
                                        />
                                    ) : (
                                        <IconEraser
                                            stroke={2}
                                            className="size-5 text-kumo-subtle group-hover:text-kumo-default"
                                        />
                                    )}
                                </TooltipTrigger>

                                <TooltipContent className="px-2 py-1 text-xs">
                                    {removing
                                        ? `Keep ${label}`
                                        : `Remove ${label}`}
                                </TooltipContent>
                            </Tooltip>
                        </div>
                    )
                }
                advanced={definition.advanced ?? false}
            />
        );
    }

    const value = draft[key] ?? state.values[key];

    if (kind === "toggle") {
        return (
            <ToggleRow
                containerClassName={containerClassName}
                label={label}
                description={description ?? "Applies to this installation."}
                checked={value === true}
                onChange={(next) => onChange(key, next)}
                disabled={disabled}
                orientation={orientation}
                required={required}
                advanced={definition.advanced ?? false}
            />
        );
    }

    const common: ConfigFieldCommonProps = {
        containerClassName,
        label,
        name: key,
        disabled,
        hint: description,
        orientation,
        hintClassName: "break-words [overflow-wrap:anywhere]",
    };

    if (kind === "country" || kind === "region") {
        const country = draft.country ?? state.values.country;
        const options =
            kind === "country" ? holidayLocations : holidayRegions(country);

        return (
            <SelectField
                {...common}
                value={String(value)}
                disabled={disabled || (kind === "region" && !country)}
                onValueChange={(next) => onChange(key, next)}
            >
                <option value="">
                    {kind === "country"
                        ? "Choose country"
                        : "National holidays only"}
                </option>
                {options.map((option) => (
                    <option key={option.code} value={option.code}>
                        {option.name}
                    </option>
                ))}
            </SelectField>
        );
    }

    if (kind === "select")
        return (
            <SelectField
                {...common}
                className="dark:text-foreground"
                value={String(value)}
                onValueChange={(next) => onChange(key, next)}
                required={required}
                advanced={definition.advanced ?? false}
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
                required={required}
                advanced={definition.advanced ?? false}
            />
        );

    if (kind === "currency")
        return (
            <CurrencyField
                itemKey={key}
                common={common}
                value={String(value)}
                onChange={(next) => {
                    if (!disabled) onChange(key, next);
                }}
                required={required}
                advanced={definition.advanced ?? false}
            />
        );

    if (kind === "stashProductKey")
        return (
            <StashProductKeyField
                {...common}
                type="text"
                hintClassName="break-words [overflow-wrap:anywhere]"
                value={String(value)}
                onChange={(event) => onChange(key, event.target.value)}
                placeholder="eg. XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
                className="placeholder:normal-case!"
                required={required}
                advanced={definition.advanced ?? false}
            />
        );

    if (kind === "number")
        return (
            <NumberField
                {...common}
                decimals={0}
                min={definition.min}
                max={definition.max}
                value={typeof value === "number" ? value : String(value)}
                onInput={(event) => {
                    const text = event.currentTarget.value.replaceAll(",", "");
                    onChange(key, text === "" ? "" : Number(text));
                }}
                className="max-w-24"
                required={required}
                advanced={definition.advanced ?? false}
            />
        );

    return (
        <Field
            {...common}
            required={required}
            hintClassName="break-words [overflow-wrap:anywhere]"
            type={kind === "email" || kind === "url" ? kind : "text"}
            value={String(value)}
            onChange={(event) => onChange(key, event.target.value)}
            placeholder={definition.placeholder ?? undefined}
            advanced={definition.advanced ?? false}
            pattern={
                // Handle IPv4 addresses for custom DNS resolvers
                [
                    "network_custom_dns_resolver_ipv4_primary",
                    "network_custom_dns_resolver_ipv4_secondary",
                ].includes(key)
                    ? "^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?).){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$"
                    : // Handle IPv6 addresses for custom DNS resolvers
                      [
                            "network_custom_dns_resolver_ipv6_primary",
                            "network_custom_dns_resolver_ipv6_secondary",
                        ].includes(key)
                      ? "^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]).){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]).){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$"
                      : undefined
            }
        />
    );
}

function RequiredConfigField({
    label,
    hint,
    orientation,
    containerClassName,
}: Pick<ConfigFieldDefinition, "label" | "hint"> &
    Pick<ConfigFieldProps, "orientation"> & { containerClassName?: string }) {
    const Comp = orientation === "horizontal" ? "li" : "div";

    return (
        <Comp
            className={cn(
                "min-w-0 space-y-1 sm:col-span-2",
                orientation === "horizontal" && "py-6",
                containerClassName,
            )}
        >
            <p className="text-sm font-medium">{label} · Required</p>
            <p className="text-sm text-kumo-subtle">{hint}</p>
        </Comp>
    );
}
