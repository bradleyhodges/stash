import { keys } from "../keys";
import {
    configEnvironmentName,
    type InstanceConfig,
    type InstanceConfigKey,
    instanceConfigFields,
    instanceConfigKeys,
    instanceConfigSchema,
    isSecretConfigKey,
    type PublicInstanceConfig,
    type SecretConfigKey,
    secretConfigKeys,
} from "./schema";

const env = keys();

type Environment = Readonly<Record<string, string | undefined>>;

export interface StoredInstanceConfig {
    version: number;
    updated_at: string;
    values: InstanceConfig;
}

export class InstanceConfigError extends Error {
    constructor(
        message: string,
        public readonly status = 400,
    ) {
        super(message);
        this.name = "InstanceConfigError";
    }
}

/**
 * Applies deployment overrides to the stored instance configuration.
 *
 * @param stored - The validated saved configuration.
 * @param environment - Explicit environment strings, which take precedence over runtime defaults.
 *
 * @returns A validated configuration with values coerced according to their fields.
 *
 * @throws {InstanceConfigError} If an override is invalid or the combined settings conflict.
 */
export const applyEnvironmentOverrides = (
    stored: InstanceConfig,
    environment: Environment = process.env,
): InstanceConfig => {
    const effectiveEnvironment: Environment = { ...env, ...environment };
    const values: Record<string, unknown> = { ...stored };
    const defaults = instanceConfigFields.parse({});

    for (const key of instanceConfigKeys) {
        const name = configEnvironmentName(key);
        const raw = effectiveEnvironment[name];
        if (raw === undefined) continue;

        // Parse explicit false and zero as overrides and reject ambiguous value strings
        let value: unknown = raw;
        if (typeof defaults[key] === "boolean") {
            value = parseBooleanOverride(name, raw);
        } else if (typeof defaults[key] === "number") {
            if (!/^-?\d+$/.test(raw))
                throw new InstanceConfigError(
                    `Invalid ${name} configuration`,
                    503,
                );
            value = Number(raw);
        }

        if (!instanceConfigFields.shape[key].safeParse(value).success)
            throw new InstanceConfigError(`Invalid ${name} configuration`, 503);
        values[key] = value;
    }

    // Check cross-field constraints again after individual overrides have been applied
    const result = instanceConfigSchema.safeParse(values);
    if (!result.success)
        throw new InstanceConfigError(
            "Instance configuration contains incompatible settings",
            503,
        );

    return result.data;
};

/** Apply the same strict switch values to full settings reads and individual permission checks. */
export const parseBooleanOverride = (name: string, raw: string): boolean => {
    if (raw !== "true" && raw !== "false")
        throw new InstanceConfigError(`Invalid ${name} configuration`, 503);

    return raw === "true";
};

export type InstanceConfigState = {
    version: number;
    updatedAt: string;
    values: PublicInstanceConfig;
    overrides: Record<InstanceConfigKey, boolean>;
    secrets: Record<SecretConfigKey, { configured: boolean; saved: boolean }>;
};

/** Only nonsecret values and credential presence may cross the admin API boundary. */
export const publicInstanceConfig = (
    stored: StoredInstanceConfig,
    environment: Environment = process.env,
): InstanceConfigState => {
    const effectiveEnvironment: Environment = { ...env, ...environment };
    const effective = applyEnvironmentOverrides(
        stored.values,
        effectiveEnvironment,
    );

    // Keep values and presence indicators in separate projections so credentials stay private
    const values = Object.fromEntries(
        instanceConfigKeys
            .filter((key) => !isSecretConfigKey(key))
            .map((key) => [key, effective[key]]),
    ) as PublicInstanceConfig;
    const overrides = Object.fromEntries(
        instanceConfigKeys.map((key) => [
            key,
            effectiveEnvironment[configEnvironmentName(key)] !== undefined,
        ]),
    ) as Record<InstanceConfigKey, boolean>;
    const secrets = Object.fromEntries(
        secretConfigKeys.map((key) => [
            key,
            { configured: !!effective[key], saved: !!stored.values[key] },
        ]),
    ) as Record<SecretConfigKey, { configured: boolean; saved: boolean }>;

    return {
        version: stored.version,
        updatedAt: stored.updated_at,
        values,
        overrides,
        secrets,
    };
};
