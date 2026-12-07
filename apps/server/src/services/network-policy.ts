import { isAbsolute, join } from "node:path";
import { instanceConfigFields } from "@repo/database/instance-config/schema";
import { createNetworkClient } from "@repo/network/client";
import type { DnsDependencies } from "@repo/network/dns";
import { type NetworkSettings, networkPolicy } from "@repo/network/settings";
import { hybridTls, tlsErrorCause } from "@repo/network/tls";
import { z } from "zod";
import type { Environment } from "../config.js";
import {
    privateDirectory,
    readPrivateJson,
    withBackupLock,
    writePrivateJson,
} from "./backups/private-files.js";
import { withDeadline } from "./pro/deadline.js";
import { cancelled, ProError } from "./pro/errors.js";

const CONFIGURATION_TIMEOUT_MS = 1_000;
const MAX_CONFIGURATION_TIMEOUT_MS = 5_000;
const WRITER_DRAIN_TIMEOUT_MS = 45_000;
const MAX_ADDRESS_LENGTH = 45;
const INTEGER_SETTING = /^-?\d+$/;

const settingsSchema = z.strictObject({
    is_network_use_dns_cache: z.boolean(),
    network_dns_cache_min_ttl: z.number().int(),
    network_dns_cache_max_ttl: z.number().int(),
    is_network_use_custom_dns_resolver: z.boolean(),
    network_custom_dns_resolver_ipv4_primary: z
        .string()
        .max(MAX_ADDRESS_LENGTH),
    network_custom_dns_resolver_ipv4_secondary: z
        .string()
        .max(MAX_ADDRESS_LENGTH),
    network_custom_dns_resolver_ipv6_primary: z
        .string()
        .max(MAX_ADDRESS_LENGTH),
    network_custom_dns_resolver_ipv6_secondary: z
        .string()
        .max(MAX_ADDRESS_LENGTH),
    is_network_force_ipv4_resolution: z.boolean(),
    is_network_api_request_timeout_secs: z.number().int(),
});

const SETTINGS_KEYS = Object.keys(
    settingsSchema.shape,
) as (keyof NetworkSettings)[];

const snapshotSchema = z.strictObject({
    version: z.literal(1),
    settings: settingsSchema,
});

const DEFAULT_SETTINGS = instanceConfigFields.parse({});

const UNAVAILABLE_CODES = new Set([
    "ECONNREFUSED",
    "ECONNRESET",
    "ETIMEDOUT",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "EPIPE",
    "EAI_AGAIN",
    "ENOTFOUND",
    "CONNECTION_CLOSED",
    "CONNECTION_ENDED",
    "CONNECTION_DESTROYED",
    "CONNECT_TIMEOUT",
    "08000",
    "08001",
    "08003",
    "08004",
    "08006",
    "08007",
    "08P01",
    "53300",
    "57P01",
    "57P02",
    "57P03",
    "57014",
]);

interface ProNetworkOptions {
    dataDirectory: string;
    env?: Environment;
    /** Read-only adapter; late results cannot persist policy or start network operations. */
    loadSettings?: () => Promise<unknown>;
    configurationTimeoutMs?: number;
    dns?: DnsDependencies;
}

interface ProNetwork {
    fetch: ReturnType<typeof createNetworkClient>["fetch"];
    pause: (settings?: { signal?: AbortSignal }) => Promise<() => void>;
    close: () => Promise<void>;
}

/**
 * Creates a Pro client with a validated network policy that survives database outages and restarts.
 *
 * @param options - The private state location, environment and optional adapters.
 *
 * @returns The client and its lifecycle controls.
 *
 * @throws {ProError} If the data directory or configuration timeout is invalid.
 */
export const createProNetwork = (options: ProNetworkOptions): ProNetwork => {
    if (!isAbsolute(options.dataDirectory))
        throw new ProError("storage_unavailable");

    const environment = options.env ?? process.env;
    const directory = join(options.dataDirectory, "pro-network");
    const path = join(directory, "policy.json");
    const timeout = options.configurationTimeoutMs ?? CONFIGURATION_TIMEOUT_MS;
    if (
        !Number.isSafeInteger(timeout) ||
        timeout < 1 ||
        timeout > MAX_CONFIGURATION_TIMEOUT_MS
    )
        throw new ProError("invalid_request");

    const source = options.loadSettings ?? loadDatabaseSettings;
    const operations = new Set<Promise<NetworkSettings>>();
    let pendingSource: Promise<unknown> | undefined;
    let paused = 0;
    let closed = false;
    let epoch = new AbortController();

    /** Shares an unfinished database read after a caller has stopped waiting for it. */
    const readSource = (): Promise<unknown> => {
        pendingSource ??= Promise.resolve()
            .then(source)
            .finally(() => {
                pendingSource = undefined;
            });

        return pendingSource;
    };

    /** Loads policy and tracks its filesystem writer until the operation settles. */
    const load = (): Promise<NetworkSettings> => {
        if (closed) return Promise.reject(new ProError("cancelled"));
        if (paused) return Promise.reject(new ProError("busy"));

        const signal = epoch.signal;
        const operation = (async (): Promise<NetworkSettings> => {
            try {
                await privateDirectory(options.dataDirectory);

                return await withBackupLock(
                    directory,
                    signal,
                    async (lockSignal): Promise<NetworkSettings> => {
                        // Read the previous policy under the same lock used for publication
                        const raw = await readPrivateJson(path);
                        const parsed =
                            raw === null ? null : snapshotSchema.safeParse(raw);
                        if (parsed && !parsed.success)
                            throw new ProError("storage_unavailable");

                        const saved = parsed?.success
                            ? validate(parsed.data.settings)
                            : null;
                        let stored: NetworkSettings;

                        try {
                            const fresh = await withDeadline(
                                readSource,
                                lockSignal,
                                timeout,
                            );
                            // Only a validated database result can replace the snapshot
                            stored = validate(fresh);
                        } catch (error) {
                            // Use the saved policy only when the configuration source is unavailable
                            cancelled(lockSignal);
                            if (!unavailable(error)) throw error;
                            if (!saved)
                                throw new ProError("service_unconfigured");

                            return effective(saved, environment);
                        }

                        // Validate deployment overrides before persisting the database values
                        const resolved = effective(stored, environment);
                        cancelled(lockSignal);
                        if (JSON.stringify(saved) !== JSON.stringify(stored))
                            await writePrivateJson(path, {
                                version: 1,
                                settings: stored,
                            });
                        cancelled(lockSignal);

                        return resolved;
                    },
                );
            } catch (error) {
                if (signal.aborted) throw new ProError("cancelled");
                if (error instanceof ProError) throw error;
                throw new ProError("storage_unavailable");
            }
        })();

        // Maintenance must track this writer even if its original caller stops waiting
        operations.add(operation);
        void operation
            .finally(() => operations.delete(operation))
            .catch(() => {});

        return operation;
    };

    const client = createNetworkClient(load, options.dns, hybridTls);

    return {
        /** Preserves TLS diagnostics for API requests and signed backup transfers. */
        fetch: async (
            input: Parameters<ProNetwork["fetch"]>[0],
            init?: RequestInit,
        ): Promise<Response> => {
            try {
                return await client.fetch(input, init);
            } catch (error) {
                const cause = tlsErrorCause(error);
                if (cause)
                    throw new ProError("pro_tls_failed", undefined, undefined, {
                        cause,
                    });

                throw error;
            }
        },
        /** Pauses policy writers, drains their operations and returns a release callback. */
        pause: async (
            settings: { signal?: AbortSignal } = {},
        ): Promise<() => void> => {
            cancelled(settings.signal);
            paused++;
            epoch.abort();
            let released = false;

            const release = (): void => {
                if (released) return;
                released = true;
                paused--;
                if (!paused && !closed) epoch = new AbortController();
            };

            try {
                await withDeadline(
                    async () => {
                        await Promise.allSettled([...operations]);
                    },
                    settings.signal,
                    WRITER_DRAIN_TIMEOUT_MS,
                );

                return release;
            } catch (error) {
                release();
                throw error;
            }
        },
        /** Cancels and drains policy writers before closing their client. */
        close: async (): Promise<void> => {
            closed = true;
            epoch.abort();
            await Promise.allSettled([...operations]);
            await client.close();
        },
    };
};

/**
 * Reads the network columns without performing filesystem writes.
 *
 * @returns The database values with legacy nulls and integer strings normalized.
 *
 * @throws {ProError} If there is no configuration row.
 */
const loadDatabaseSettings = async (): Promise<unknown> => {
    const { transactionClient } = await import("@repo/database/transaction");
    const sql = transactionClient();
    const [row] = await sql<Record<string, unknown>[]>`
        select is_network_use_dns_cache, network_dns_cache_min_ttl, network_dns_cache_max_ttl,
            is_network_use_custom_dns_resolver, network_custom_dns_resolver_ipv4_primary,
            network_custom_dns_resolver_ipv4_secondary, network_custom_dns_resolver_ipv6_primary,
            network_custom_dns_resolver_ipv6_secondary, is_network_force_ipv4_resolution,
            is_network_api_request_timeout_secs
        from stash.instance_config where singleton`;
    if (!row) throw new ProError("service_unconfigured");

    // Match the instance schema defaults for older databases with nullable fields
    return Object.fromEntries(
        SETTINGS_KEYS.map((key) => {
            let value = row[key] ?? DEFAULT_SETTINGS[key];
            if (
                typeof DEFAULT_SETTINGS[key] === "number" &&
                typeof value === "string" &&
                INTEGER_SETTING.test(value)
            )
                value = Number(value);

            return [key, value];
        }),
    );
};

/** Checks the stored shape and the constraints of the runtime DNS policy. */
const validate = (value: unknown): NetworkSettings => {
    const parsed = settingsSchema.safeParse(value);
    if (!parsed.success) throw new ProError("service_unconfigured");

    try {
        networkPolicy(parsed.data);
    } catch {
        throw new ProError("service_unconfigured");
    }

    return parsed.data;
};

/** Limits snapshot fallback to database availability errors and read timeouts. */
const unavailable = (error: unknown): boolean => {
    if (error instanceof ProError) return error.code === "request_timeout";
    if (error instanceof AggregateError)
        return error.errors.length > 0 && error.errors.every(unavailable);

    return (
        error instanceof Error &&
        "code" in error &&
        typeof error.code === "string" &&
        UNAVAILABLE_CODES.has(error.code)
    );
};

/** Reapply deployment overrides, including explicit false, zero and cleared DNS fields. */
const effective = (
    settings: NetworkSettings,
    environment: Environment,
): NetworkSettings => {
    const result: Record<string, unknown> = { ...settings };

    // Decode overrides using the type of each stored value before validating the merged policy
    for (const key of SETTINGS_KEYS) {
        const raw = environment[`STASH_${key.toUpperCase()}`];
        if (raw === undefined) continue;

        if (typeof settings[key] === "boolean") {
            if (raw !== "true" && raw !== "false")
                throw new ProError("service_unconfigured");
            result[key] = raw === "true";
        } else if (typeof settings[key] === "number") {
            if (!INTEGER_SETTING.test(raw))
                throw new ProError("service_unconfigured");
            result[key] = Number(raw);
        } else result[key] = raw;
    }

    return validate(result);
};
