import "server-only";

import { resolve } from "node:path";
import type { LogLevel } from "./log-record";

const ENV_CREDENTIAL_KEY_PATTERN =
    /(?:^|_)(?:PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY|ENCRYPTION_KEY|PRODUCT_KEY)$/;

const LOG_LEVELS: readonly LogLevel[] = ["error", "warn", "info", "debug"];

export interface LogConfiguration {
    stream?: "application" | "core";
    directory: string;
    fileEnabled: boolean;
    maxBytes: number;
    maxFiles: number;
    level: LogLevel;
}

/**
 * Resolves storage and rotation settings shared by the log writer and reader.
 *
 * @param env - The runtime environment whose log settings take precedence over defaults.
 *
 * @returns The absolute storage path, logging level and bounded rotation settings.
 */
export const logConfiguration = (
    env: Partial<NodeJS.ProcessEnv> = process.env,
): LogConfiguration => {
    // Mounted runtime logs must not be traced into the deployment bundle
    const directory = resolve(
        /* turbopackIgnore: true */
        env.STASH_LOG_DIR ||
            (process.platform === "win32" ? ".cache/logs" : "/logs"),
    );

    // Hosted instances require an explicit opt-in for file logging
    const fileEnabled =
        env.STASH_LOG_FILE === "true" ||
        (env.STASH_LOG_FILE !== "false" && !env.VERCEL);

    return {
        directory,
        fileEnabled,
        maxBytes: bounded(
            env.STASH_LOG_MAX_BYTES,
            10 * 1024 * 1024,
            64 * 1024,
            100 * 1024 * 1024,
        ),
        maxFiles: bounded(env.STASH_LOG_MAX_FILES, 5, 2, 20),
        level:
            LOG_LEVELS.find((level) => level === env.STASH_LOG_LEVEL) ?? "info",
    };
};

/**
 * Collects known credentials so the writer and reader can redact their exact values.
 *
 * @param env - The server environment to inspect.
 *
 * @returns Unique values in descending length order so overlapping credentials are redacted in full.
 */
export const logEnvironmentCredentials = (
    env: NodeJS.ProcessEnv = process.env,
): string[] => {
    // Select credentials by variable name before adding database connection values
    const credentials = new Set<string>();
    for (const [key, value] of Object.entries(env))
        if (value && ENV_CREDENTIAL_KEY_PATTERN.test(key))
            credentials.add(value);

    // Database failures may mention only the decoded password and omit the connection URL
    for (const value of [env.DATABASE_URL, env.MIGRATION_DATABASE_URL]) {
        if (!value) continue;
        credentials.add(value);

        const password = URL.parse(value)?.password;
        if (!password) continue;
        credentials.add(password);

        try {
            credentials.add(decodeURIComponent(password));
        } catch {
            // The encoded value is still available for redaction
        }
    }

    return [...credentials].sort((left, right) => right.length - left.length);
};

/**
 * Gives each process its own file names so independent writers can rotate safely.
 *
 * @param index - Zero for the active log or the positive rotation index.
 * @param stream - The process that owns the file.
 *
 * @returns The basename shared by the stream's reader and writer.
 */
export const logFilename = (
    index: number = 0,
    stream: "application" | "core" = "application",
): string => (index === 0 ? `${stream}.log` : `${stream}${index}.log`);

/**
 * Falls back to the default for invalid or out-of-range integer settings.
 *
 * @param value - The raw environment value.
 * @param fallback - The default for the setting.
 * @param min - The first accepted value.
 * @param max - The last accepted value.
 *
 * @returns The accepted safe integer or the default.
 */
const bounded = (
    value: string | undefined,
    fallback: number,
    min: number,
    max: number,
): number => {
    const parsed = Number(value);

    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max
        ? parsed
        : fallback;
};
