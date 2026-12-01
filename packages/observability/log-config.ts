import "server-only";

import { resolve } from "node:path";

import type { LogLevel } from "./log-record";

export interface LogConfiguration {
    stream?: "application" | "core";
    directory: string;
    fileEnabled: boolean;
    maxBytes: number;
    maxFiles: number;
    level: LogLevel;
}

/** Collect exact environment credentials for the server-side log writer and reader. */
export const logEnvironmentCredentials = (
    env: NodeJS.ProcessEnv = process.env,
): string[] => {
    const credentials = new Set<string>();
    for (const [key, value] of Object.entries(env))
        if (
            value &&
            /(?:^|_)(?:PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY|ENCRYPTION_KEY|PRODUCT_KEY)$/.test(
                key,
            )
        )
            credentials.add(value);

    // Database failures may mention only the decoded password and omit the connection URL.
    for (const value of [env.DATABASE_URL, env.MIGRATION_DATABASE_URL]) {
        if (!value) continue;
        credentials.add(value);
        const password = URL.parse(value)?.password;
        if (!password) continue;
        credentials.add(password);
        try {
            credentials.add(decodeURIComponent(password));
        } catch {
            // The encoded value is still available for redaction.
        }
    }

    return [...credentials].sort((left, right) => right.length - left.length);
};

function bounded(
    value: string | undefined,
    fallback: number,
    min: number,
    max: number,
) {
    const parsed = Number(value);

    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max
        ? parsed
        : fallback;
}

export function logConfiguration(
    env: Partial<NodeJS.ProcessEnv> = process.env,
): LogConfiguration {
    return {
        // Mounted runtime logs must not be traced into the deployment bundle.
        directory: resolve(
            /* turbopackIgnore: true */
            env.STASH_LOG_DIR ||
                (process.platform === "win32" ? ".cache/logs" : "/logs"),
        ),
        fileEnabled:
            env.STASH_LOG_FILE === "true" ||
            (env.STASH_LOG_FILE !== "false" && !env.VERCEL),
        maxBytes: bounded(
            env.STASH_LOG_MAX_BYTES,
            10 * 1024 * 1024,
            64 * 1024,
            100 * 1024 * 1024,
        ),
        maxFiles: bounded(env.STASH_LOG_MAX_FILES, 5, 2, 20),
        level: ["error", "warn", "info", "debug"].includes(
            env.STASH_LOG_LEVEL ?? "",
        )
            ? (env.STASH_LOG_LEVEL as LogLevel)
            : "info",
    };
}

/** Fixed process namespaces prevent independent writers from racing the same rotation files. */
export const logFilename = (
    index = 0,
    stream: "application" | "core" = "application",
) => (index === 0 ? `${stream}.log` : `${stream}${index}.log`);
