import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import type {
    InstanceConfig,
    InstanceConfigKey,
} from "@repo/database/instance-config/schema";

import type {
    ConfigBooleanKey,
    ConfigFieldDefinition,
} from "./config-sections";

/** Conditions use the current draft, while server-managed switches remain authoritative. */
export function resolveConfigFieldState(
    definition: ConfigFieldDefinition,
    state: InstanceConfigState,
    draft: Partial<InstanceConfig>,
) {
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
}

/** Keep inactive edits in the UI draft, but leave their saved values unchanged on submit. */
export function configDraftForSubmission(
    definitions: readonly ConfigFieldDefinition[],
    state: InstanceConfigState,
    draft: Partial<InstanceConfig>,
): Partial<InstanceConfig> {
    const fields = new Map(
        definitions.map((definition) => [definition.key, definition]),
    );

    return Object.fromEntries(
        Object.entries(draft).filter(([key]) => {
            const fieldKey = key as InstanceConfigKey;
            if (state.overrides[fieldKey]) return false;
            const definition = fields.get(fieldKey);

            return (
                !definition ||
                !resolveConfigFieldState(definition, state, draft).hidden
            );
        }),
    );
}
