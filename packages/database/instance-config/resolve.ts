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

/** Resolve explicit environment overrides without coercing false or zero away. */
export function applyEnvironmentOverrides(
    stored: InstanceConfig,
    environment: Environment = process.env,
): InstanceConfig {
    environment = { ...env, ...environment };
    const values: Record<string, unknown> = { ...stored };
    const defaults = instanceConfigFields.parse({});
    for (const key of instanceConfigKeys) {
        const name = configEnvironmentName(key);
        const raw = environment[name];
        if (raw === undefined) continue;
        let value: unknown = raw;
        if (typeof defaults[key] === "boolean") {
            if (raw !== "true" && raw !== "false")
                throw new InstanceConfigError(
                    `Invalid ${name} configuration`,
                    503,
                );
            value = raw === "true";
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
    const result = instanceConfigSchema.safeParse(values);
    if (!result.success)
        throw new InstanceConfigError(
            "Instance configuration contains incompatible settings",
            503,
        );

    return result.data;
}

/** Only nonsecret values and credential presence may cross the admin API boundary. */
export function publicInstanceConfig(
    stored: StoredInstanceConfig,
    environment: Environment = process.env,
) {
    environment = { ...env, ...environment };
    const effective = applyEnvironmentOverrides(stored.values, environment);
    const values = Object.fromEntries(
        instanceConfigKeys
            .filter((key) => !isSecretConfigKey(key))
            .map((key) => [key, effective[key]]),
    ) as PublicInstanceConfig;
    const overrides = Object.fromEntries(
        instanceConfigKeys.map((key) => [
            key,
            environment[configEnvironmentName(key)] !== undefined,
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
}
export type InstanceConfigState = ReturnType<typeof publicInstanceConfig>;
