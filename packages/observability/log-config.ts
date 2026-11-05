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
