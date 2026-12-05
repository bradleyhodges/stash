import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import {
    type InstanceConfig,
    instanceConfigKeys,
    isSecretConfigKey,
} from "@repo/database/instance-config/schema";
import type {
    ConfigBooleanKey,
    ConfigFieldDefinition,
} from "../config-sections";

/**
 * Resolves field conditions against the current draft and authoritative environment values.
 *
 * @param definition - The display and validation rules for the field.
 * @param state - The saved configuration and overrides.
 * @param draft - The local edits applied to the saved configuration.
 *
 * @returns Whether the field is hidden and whether it currently requires a value.
 */
export const resolveConfigFieldState = (
    definition: ConfigFieldDefinition,
    state: InstanceConfigState,
    draft: Partial<InstanceConfig>,
): { hidden: boolean; required: boolean } => {
    const checked = (key: ConfigBooleanKey) =>
        state.overrides[key]
            ? state.values[key]
            : (draft[key] ?? state.values[key]);
    const hidden = Boolean(
        (definition.hideIfKeyIsTrue &&
            checked(definition.hideIfKeyIsTrue) === true) ||
            (definition.hideIfKeyIsFalse &&
                checked(definition.hideIfKeyIsFalse) === false),
    );
    const required =
        !hidden &&
        Boolean(
            definition.required ||
                definition.key === "instance_name" ||
                (definition.requiredIfKeyIsTrue &&
                    checked(definition.requiredIfKeyIsTrue) === true),
        );

    return { hidden, required };
};

/**
 * Builds a patch from editable, active fields while preserving inactive edits in the form.
 *
 * @param definitions - The fields associated with the settings form.
 * @param state - The saved configuration and overrides.
 * @param draft - The complete draft held by the form.
 *
 * @returns The effective configuration patch for submission.
 */
export const configDraftForSubmission = (
    definitions: readonly ConfigFieldDefinition[],
    state: InstanceConfigState,
    draft: Partial<InstanceConfig>,
): Partial<InstanceConfig> => {
    const fields = new Map(
        definitions.map((definition) => [definition.key, definition]),
    );
    const submission = configDraftWithoutOverrides(state, draft);

    // Keep staged edits in the form when their fields are inactive or cannot be cleared
    for (const [key, definition] of fields) {
        if (!Object.hasOwn(submission, key)) continue;

        const { hidden, required } = resolveConfigFieldState(
            definition,
            state,
            draft,
        );
        if (
            hidden ||
            (required && submission[key] === "" && isSecretConfigKey(key))
        )
            delete submission[key];
    }

    return submission;
};

/**
 * Removes edits to fields that are now controlled by the server environment.
 *
 * @param state - The server snapshot that determines which fields can be edited.
 * @param draft - The edits to reconcile against that snapshot.
 *
 * @returns A copy of the draft containing only locally managed edits.
 */
export const configDraftWithoutOverrides = (
    state: InstanceConfigState,
    draft: Partial<InstanceConfig>,
): Partial<InstanceConfig> => {
    const editable = { ...draft };
    for (const key of instanceConfigKeys)
        if (state.overrides[key]) delete editable[key];

    return editable;
};
