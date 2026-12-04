import { isAbsolute, join } from "node:path";

import { instanceConfigFields } from "@repo/database/instance-config/schema";
import { createNetworkClient } from "@repo/network/client";
import type { DnsDependencies } from "@repo/network/dns";
import { type NetworkSettings, networkPolicy } from "@repo/network/settings";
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

const settingsSchema = z.strictObject({
    is_network_use_dns_cache: z.boolean(),
    network_dns_cache_min_ttl: z.number().int(),
    network_dns_cache_max_ttl: z.number().int(),
    is_network_use_custom_dns_resolver: z.boolean(),
    network_custom_dns_resolver_ipv4_primary: z.string().max(45),
    network_custom_dns_resolver_ipv4_secondary: z.string().max(45),
    network_custom_dns_resolver_ipv6_primary: z.string().max(45),
    network_custom_dns_resolver_ipv6_secondary: z.string().max(45),
    is_network_force_ipv4_resolution: z.boolean(),
    is_network_api_request_timeout_secs: z.number().int(),
});
const settingsKeys = Object.keys(
    settingsSchema.shape,
) as (keyof NetworkSettings)[];
const snapshotSchema = z.strictObject({
    version: z.literal(1),
    settings: settingsSchema,
});
const defaults = instanceConfigFields.parse({});
// Both Pro's Workers and signed Supabase Storage endpoints support this hybrid group.
const proFetchTls = {
    minVersion: "TLSv1.3",
    ciphers: "TLS_CHACHA20_POLY1305_SHA256",
    ecdhCurve: "X25519MLKEM768",
} as const;
const certificateErrors = new Set([
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "SELF_SIGNED_CERT_IN_CHAIN",
    "UNABLE_TO_GET_ISSUER_CERT",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);
const unavailableCodes = new Set([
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

function validate(value: unknown): NetworkSettings {
    const parsed = settingsSchema.safeParse(value);
    if (!parsed.success) throw new ProError("service_unconfigured");
    try {
        networkPolicy(parsed.data);
    } catch {
        throw new ProError("service_unconfigured");
    }

    return parsed.data;
}

/** Reapply deployment overrides, including explicit false, zero and cleared DNS fields. */
function effective(
    settings: NetworkSettings,
    environment: Environment,
): NetworkSettings {
    const result: Record<string, unknown> = { ...settings };
    for (const key of settingsKeys) {
        const raw = environment[`STASH_${key.toUpperCase()}`];
        if (raw === undefined) continue;
        if (typeof settings[key] === "boolean") {
            if (raw !== "true" && raw !== "false")
                throw new ProError("service_unconfigured");
            result[key] = raw === "true";
        } else if (typeof settings[key] === "number") {
            if (!/^-?\d+$/.test(raw))
                throw new ProError("service_unconfigured");
            result[key] = Number(raw);
        } else result[key] = raw;
    }

    return validate(result);
}

function unavailable(error: unknown): boolean {
    if (error instanceof ProError) return error.code === "request_timeout";
    if (error instanceof AggregateError)
        return error.errors.length > 0 && error.errors.every(unavailable);

    return (
        error instanceof Error &&
        "code" in error &&
        typeof error.code === "string" &&
        unavailableCodes.has(error.code)
    );
}

/** Only nonsecret network columns are read; a delayed read has no filesystem side effects. */
async function loadDatabaseSettings(): Promise<unknown> {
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

    // Existing instance configuration treats legacy NULL fields as their schema defaults.
    return Object.fromEntries(
        settingsKeys.map((key) => {
            let value = row[key] ?? defaults[key];
            if (
                typeof defaults[key] === "number" &&
                typeof value === "string" &&
                /^-?\d+$/.test(value)
            )
                value = Number(value);

            return [key, value];
        }),
    );
}

interface Options {
    dataDirectory: string;
    env?: Environment;
    /** Read-only adapter; late results cannot persist policy or start network operations. */
    loadSettings?: () => Promise<unknown>;
    configurationTimeoutMs?: number;
    dns?: DnsDependencies;
}

/** Pro-only network client with durable validated policy for database outages and restarts. */
export function createProNetwork(options: Options) {
    if (!isAbsolute(options.dataDirectory))
        throw new ProError("storage_unavailable");
    const environment = options.env ?? process.env;
    const directory = join(options.dataDirectory, "pro-network"),
        path = join(directory, "policy.json");
    const timeout = options.configurationTimeoutMs ?? 1000;
    if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 5000)
        throw new ProError("invalid_request");
    const source = options.loadSettings ?? loadDatabaseSettings;
    const operations = new Set<Promise<unknown>>();
    let pendingSource: Promise<unknown> | undefined;
    let paused = 0,
        closed = false,
        epoch = new AbortController();
    function readSource() {
        // A bounded waiter may leave its read pending. Reuse that read until it settles.
        pendingSource ??= Promise.resolve()
            .then(source)
            .finally(() => {
                pendingSource = undefined;
            });

        return pendingSource;
    }
    function load() {
        if (closed) return Promise.reject(new ProError("cancelled"));
        if (paused) return Promise.reject(new ProError("busy"));
        const signal = epoch.signal;
        const operation = (async () => {
            try {
                await privateDirectory(options.dataDirectory);

                return await withBackupLock(
                    directory,
                    signal,
                    async (lockSignal) => {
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
                            // Validation errors never fall back to an older policy.
                            stored = validate(fresh);
                        } catch (error) {
                            cancelled(lockSignal);
                            if (!unavailable(error)) throw error;
                            if (!saved)
                                throw new ProError("service_unconfigured");

                            return effective(saved, environment);
                        }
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
        operations.add(operation);
        void operation
            .finally(() => operations.delete(operation))
            .catch(() => {});

        return operation;
    }
    const client = createNetworkClient(load, options.dns, proFetchTls);

    return {
        /** Keep TLS failures actionable for API requests and signed backup transfers. */
        async fetch(
            input: Parameters<typeof client.fetch>[0],
            init?: RequestInit,
        ): Promise<Response> {
            try {
                return await client.fetch(input, init);
            } catch (error) {
                // Native fetch wraps the TLS exception in a TypeError.
                const cause = error instanceof TypeError ? error.cause : null;
                if (
                    cause instanceof Error &&
                    "code" in cause &&
                    typeof cause.code === "string" &&
                    (/^(?:ERR_SSL_|ERR_TLS_|CERT_)/.test(cause.code) ||
                        certificateErrors.has(cause.code))
                )
                    throw new ProError("pro_tls_failed", undefined, undefined, {
                        cause,
                    });

                throw error;
            }
        },
        /** Gate and drain policy writers, including loaders whose original caller already canceled. */
        async pause(settings: { signal?: AbortSignal } = {}) {
            cancelled(settings.signal);
            paused++;
            epoch.abort();
            let released = false;
            const release = () => {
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
                    45000,
                );

                return release;
            } catch (error) {
                release();
                throw error;
            }
        },
        async close() {
            closed = true;
            epoch.abort();
            await Promise.allSettled([...operations]);
            await client.close();
        },
    };
}
