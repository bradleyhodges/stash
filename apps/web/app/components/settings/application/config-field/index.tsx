import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    configEnvironmentName,
    type InstanceConfig,
    type InstanceConfigKey,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactElement } from "react";

import { resolveConfigFieldState } from "../config-field-state";
import type { ConfigFieldDefinition } from "../config-sections";
import { PublicConfigField } from "./public-config-field";
import { SecretConfigField } from "./secret-config-field";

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

/** Bind the visible setting to its current draft and apply server-managed overrides. */
export const ConfigField = ({
    definition,
    state,
    draft,
    busy,
    encryptionReady,
    onChange,
    orientation = "vertical",
}: ConfigFieldProps): ReactElement | null => {
    const { key, label, kind, hint } = definition;
    const { hidden, required } = resolveConfigFieldState(
        definition,
        state,
        draft,
    );
    if (hidden) return null;

    const containerClassName = definition.childOf
        ? "sm:data-[orientation=horizontal]:[&_[data-slot=field-layout]]:pl-6!"
        : undefined;

    if (kind === "required")
        return (
            <RequiredConfigField
                label={label}
                hint={hint}
                orientation={orientation}
                containerClassName={containerClassName}
            />
        );

    // All editable controls share the same label, layout and override policy.
    const overridden = state.overrides[key];
    const common: ConfigFieldCommonProps = {
        containerClassName,
        label,
        name: key,
        disabled: busy || overridden,
        hint: overridden
            ? `Managed by ${configEnvironmentName(key)} on the server.`
            : hint,
        orientation,
        hintClassName: "break-words [overflow-wrap:anywhere]",
    };

    // Credential inputs receive only the new draft and saved-presence flags.
    if (isSecretConfigKey(key))
        return (
            <SecretConfigField
                common={common}
                credential={state.secrets[key]}
                draftValue={draft[key]}
                overridden={overridden}
                encryptionReady={encryptionReady}
                required={required}
                advanced={definition.advanced}
                placeholder={definition.placeholder}
                onChange={(next) => onChange(key, next)}
            />
        );

    return (
        <PublicConfigField
            common={common}
            definition={definition}
            value={draft[key] ?? state.values[key]}
            country={draft.country ?? state.values.country}
            required={required}
            onChange={(next) => onChange(key, next)}
        />
    );
};

/** Render the read-only notice for a mandatory feature. */
const RequiredConfigField = ({
    label,
    hint,
    orientation,
    containerClassName,
}: Pick<ConfigFieldDefinition, "label" | "hint"> &
    Pick<ConfigFieldProps, "orientation"> & {
        containerClassName?: string;
    }): ReactElement => {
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
};
