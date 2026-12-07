import { createHash } from "node:crypto";
import { isIP } from "node:net";

const LOGO_LOOKUP_URL = "https://brandimage.usestash.net/v1/logo";
const LOGO_CONTRIBUTION_URL = "https://ingest.usestash.net/v1/logos";
const LOGO_VALIDATOR_HEADER = "X-Stash-Logo-Validator";
const LOGO_MEDIA_TYPE = "image/webp";
const REQUEST_TIMEOUT_MS = 4_000;
const MAX_LOGO_BYTES = 65_536;
const MAX_CONTRIBUTION_RESPONSE_BYTES = 1_024;
const MAX_CACHE_AGE_SECONDS = 300;
const MAX_TRACKED_KEYS = 256;

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_PENDING_REQUESTS = 8;
const MAX_LOOKUPS_PER_MINUTE = 120;
const MAX_CONTRIBUTIONS_PER_MINUTE = 10;
const MAX_CONTRIBUTIONS_PER_DAY = 100;
const LOOKUP_RETRY_MS = 60_000;
const MIN_CONTRIBUTION_RETRY_MS = 60_000;
const MAX_CONTRIBUTION_RETRY_MS = 900_000;

const LEGACY_ALIAS_MISS = Symbol("legacy merchant alias lookup is available");

export interface Logo {
    bytes: Buffer;
    sha512: string;
    contentType: "image/webp";
    cacheSeconds: number;
}

export type LogoIssue =
    | "unavailable"
    | "invalid_response"
    | "rate_limited"
    | "busy"
    | "configuration_unavailable";

export interface LogoServiceOptions {
    enabled(): Promise<boolean>;
    /** Use confirmed local entitlement state, including when its latest check has an issue. */
    isPro(): Promise<boolean>;
    fetch: typeof fetch;
    report?(
        code: LogoIssue,
        error?: unknown,
        context?: {
            operation?: "lookup" | "contribute";
            stage?: string;
            status?: number;
            retryAfterMs?: number;
        },
    ): void;
    timeoutMs?: number;
    clock?: () => number;
}

export interface LogoContribution {
    domain: string;
    provider: "brandfetch" | "iconhorse";
    /** Recognized brand only, never a transaction descriptor. This value never leaves the process. */
    brand?: string | null;
}

export interface LogoService {
    lookup(domain: string, signal: AbortSignal): Promise<Logo | null>;
    contribute(input: LogoContribution, signal: AbortSignal): Promise<boolean>;
    merchant(
        identity: { domain: string | null; brand: string },
        signal: AbortSignal,
    ): Promise<Logo | null>;
    website(domain: string, signal: AbortSignal): Promise<Logo | null>;
    status(): { lastIssue: LogoIssue | null; lastIssueAt: string | null };
    close(): Promise<void>;
}

type LogoLookupResult = Logo | null | typeof LEGACY_ALIAS_MISS;

interface SharedOperation {
    promise: Promise<unknown>;
    controller: AbortController;
    subscribers: number;
    settled: boolean;
}

/**
 * Creates the server-side shared artwork client for configured instances.
 *
 * @param options - The instance preference, entitlement check and configured transport.
 *
 * @returns The client for lookups, optional contributions and graceful shutdown.
 *
 * @remarks Only the fixed service endpoints receive public domain or hashed identity hints.
 */
export const createLogoService = (options: LogoServiceOptions): LogoService => {
    const clock = options.clock ?? Date.now;
    const shutdown = new AbortController();
    const pending = new Map<string, SharedOperation>();
    const cache = new Map<string, { logo: Logo; expires: number }>();
    const attempts = new Map<string, number>();
    let lastIssue: LogoIssue | null = null;
    let lastIssueAt: string | null = null;
    let lastReportedAt = -Infinity;
    let minute = -1,
        day = -1,
        reads = 0,
        contributions = 0,
        dailyContributions = 0;

    /** Retain failure evidence while throttling repeated outage reports. */
    const report: NonNullable<LogoServiceOptions["report"]> = (
        code,
        error,
        context,
    ): void => {
        const previous = lastIssue;
        lastIssue = code;
        lastIssueAt = new Date(clock()).toISOString();

        // Keep repeated outages visible without flooding the administrator log
        if (previous !== code || clock() - lastReportedAt >= MINUTE_MS) {
            lastReportedAt = clock();
            options.report?.(code, error, context);
        }
    };

    /** Reserve bounded process-wide provider capacity before any network call. */
    const admitted = (write: boolean): boolean => {
        // Reset the process-local counters at their independent window boundaries
        const currentMinute = Math.floor(clock() / MINUTE_MS);
        const currentDay = Math.floor(clock() / DAY_MS);
        if (minute !== currentMinute) {
            minute = currentMinute;
            reads = 0;
            contributions = 0;
        }
        if (day !== currentDay) {
            day = currentDay;
            dailyContributions = 0;
        }

        // Reserve a slot only when the concurrency and operation budgets allow it
        if (pending.size >= MAX_PENDING_REQUESTS) {
            report("busy", undefined, {
                operation: write ? "contribute" : "lookup",
                stage: "admission",
            });

            return false;
        }
        if (
            write
                ? contributions >= MAX_CONTRIBUTIONS_PER_MINUTE ||
                  dailyContributions >= MAX_CONTRIBUTIONS_PER_DAY
                : reads >= MAX_LOOKUPS_PER_MINUTE
        ) {
            report("rate_limited", undefined, {
                operation: write ? "contribute" : "lookup",
                stage: "admission",
            });

            return false;
        }
        if (write) {
            contributions++;
            dailyContributions++;
        } else reads++;

        return true;
    };

    /** Fail closed when settings cannot be read, including during startup and shutdown. */
    const enabled = async (signal: AbortSignal): Promise<boolean> => {
        if (shutdown.signal.aborted || signal.aborted) return false;
        try {
            return await options.enabled();
        } catch (error) {
            report("configuration_unavailable", error, {
                stage: "configuration",
            });

            return false;
        }
    };

    /** Share one deadline-bound request while retaining cancellation ownership for each caller. */
    const run = <T>(
        key: string,
        signal: AbortSignal,
        write: boolean,
        operation: (signal: AbortSignal) => Promise<T>,
        fallback: T,
    ): Promise<T> => {
        if (shutdown.signal.aborted || signal.aborted)
            return Promise.resolve(fallback);

        // Join an existing request before reserving budget for a new operation
        const existing = pending.get(key);
        if (existing) return join(existing, signal, fallback);
        if (!admitted(write)) return Promise.resolve(fallback);

        const controller = new AbortController();
        const combined = AbortSignal.any([
            controller.signal,
            shutdown.signal,
            AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
        ]);

        // Register the entry before invoking the adapter so same-tick callers share it
        const entry: SharedOperation = {
            controller,
            subscribers: 0,
            settled: false,
            promise: Promise.resolve(fallback),
        };
        entry.promise = Promise.resolve()
            .then(() => {
                combined.throwIfAborted();
                return operation(combined);
            })
            .catch((error: unknown) => {
                if (!shutdown.signal.aborted && !controller.signal.aborted)
                    report(
                        error instanceof Error &&
                            error.message === "invalid_response"
                            ? "invalid_response"
                            : "unavailable",
                        error,
                        {
                            operation: write ? "contribute" : "lookup",
                            stage: "request",
                        },
                    );

                return fallback;
            })
            .finally(() => {
                entry.settled = true;
                pending.delete(key);
            });
        pending.set(key, entry);

        return join(entry, signal, fallback);
    };

    /** Validate cached bytes and HTTP freshness before they can enter private local storage. */
    const lookupKey = async (
        selector: { domain: string } | { merchantHash: string },
        signal: AbortSignal,
    ): Promise<LogoLookupResult> => {
        if (!(await enabled(signal))) return null;

        // Apply the current preference before returning a cached public domain lookup
        const key = new URLSearchParams(selector).toString();
        const hit = cache.get(key);
        if (hit && hit.expires > clock())
            return {
                ...hit.logo,
                cacheSeconds: Math.max(
                    0,
                    Math.floor((hit.expires - clock()) / 1000),
                ),
            };
        cache.delete(key);

        const existing = pending.get(`read:${key}`);
        if (existing) return join<LogoLookupResult>(existing, signal, null);
        if ((attempts.get(`read:${key}`) ?? 0) > clock()) return null;

        return run<LogoLookupResult>(
            `read:${key}`,
            signal,
            false,
            async (requestSignal) => {
                const started = clock();
                remember(attempts, `read:${key}`, clock() + LOOKUP_RETRY_MS);
                const response = await options.fetch(
                    `${LOGO_LOOKUP_URL}?${key}`,
                    {
                        redirect: "error",
                        cache: "no-store",
                        signal: requestSignal,
                        headers: {
                            accept: LOGO_MEDIA_TYPE,
                            [LOGO_VALIDATOR_HEADER]: "sha512",
                        },
                    },
                );
                if (!response.ok) {
                    await response.body?.cancel();
                    if (
                        "merchantHash" in selector &&
                        selector.merchantHash.length === 128 &&
                        ((response.status === 404 &&
                            response.headers.get("x-stash-api-version") ===
                                "1") ||
                            unsupportedAliasHash(response))
                    ) {
                        // Allow the older alias format to be tried again on a later lookup
                        attempts.delete(`read:${key}`);
                        return LEGACY_ALIAS_MISS;
                    }
                    if (response.status !== 404)
                        report(
                            response.status === 429
                                ? "rate_limited"
                                : "unavailable",
                            undefined,
                            {
                                operation: "lookup",
                                stage: "response",
                                status: response.status,
                                retryAfterMs: LOOKUP_RETRY_MS,
                            },
                        );

                    return null;
                }

                // Validate the bounded WebP container before hashing the representation
                const bytes = await readBounded(response, MAX_LOGO_BYTES);
                if (
                    response.headers.get("content-type") !== LOGO_MEDIA_TYPE ||
                    bytes.length < 20 ||
                    bytes.toString("ascii", 0, 4) !== "RIFF" ||
                    bytes.toString("ascii", 8, 12) !== "WEBP" ||
                    bytes.readUInt32LE(4) + 8 !== bytes.length
                )
                    throw new Error("invalid_response");

                // A worker that selected SHA-512 must supply both current integrity fields
                const sha512 = createHash("sha512").update(bytes).digest();
                const checksum = sha512.toString("hex");
                const representation = response.headers.get("repr-digest");
                const tag = response.headers.get("etag");
                const modern =
                    response.headers.get(LOGO_VALIDATOR_HEADER) === "sha512";
                const validDigest =
                    representation === null
                        ? !modern &&
                          tag ===
                              `"${createHash("sha256").update(bytes).digest("hex")}"`
                        : representation ===
                          `sha-512=:${sha512.toString("base64")}:`;
                if (!validDigest || (modern && tag !== `"${checksum}"`))
                    throw new Error("invalid_response");

                // Retain only cacheable domain responses, reduced by age and transfer time
                const cacheControl =
                    response.headers.get("cache-control") ?? "";
                const maxAge = /(?:^|,)\s*max-age=(\d+)(?:,|$)/i.exec(
                    cacheControl,
                );
                const age = response.headers.get("age") ?? "0";
                const remaining = /^\d+$/.test(age)
                    ? Math.max(
                          0,
                          Math.floor(
                              Math.min(
                                  MAX_CACHE_AGE_SECONDS,
                                  Number(maxAge?.[1] ?? 0),
                              ) -
                                  Number(age) -
                                  (clock() - started) / 1000,
                          ),
                      )
                    : 0;
                const ttl =
                    "domain" in selector &&
                    !/no-store|no-cache|private/i.test(cacheControl)
                        ? remaining * 1000
                        : 0;
                const logo: Logo = {
                    bytes,
                    sha512: checksum,
                    contentType: LOGO_MEDIA_TYPE,
                    cacheSeconds: ttl / 1000,
                };
                if (ttl > 0)
                    remember(cache, key, { logo, expires: clock() + ttl });
                attempts.delete(`read:${key}`);

                return logo;
            },
            null,
        );
    };

    /** Prefer a canonical website domain and reject URLs or private hosts before dispatch. */
    const lookup = async (
        input: string,
        signal: AbortSignal,
    ): Promise<Logo | null> => {
        const domain = logoDomain(input);
        if (!domain) return null;

        const result = await lookupKey({ domain }, signal);
        return result === LEGACY_ALIAS_MISS ? null : result;
    };

    /** Publish identity hints only after the opt-in and confirmed non-Pro policy both pass. */
    const contribute = async (
        input: LogoContribution,
        signal: AbortSignal,
    ): Promise<boolean> => {
        const domain = logoDomain(input.domain);
        if (!domain || !(await enabled(signal))) return false;

        try {
            if (await options.isPro()) return false;
        } catch (error) {
            report("configuration_unavailable", error, {
                operation: "contribute",
                stage: "entitlement",
            });

            return false;
        }

        // Include an alias only for a recognized Brandfetch identity
        const merchantHash =
            input.provider === "brandfetch" && input.brand
                ? merchantNameHash(input.brand)
                : null;
        const key = `write:${input.provider}:${domain}:${merchantHash ?? ""}`;
        const existing = pending.get(key);
        if (existing) return join(existing, signal, false);
        if ((attempts.get(key) ?? 0) > clock()) return false;

        return run(
            key,
            signal,
            true,
            async (requestSignal) => {
                remember(attempts, key, clock() + MIN_CONTRIBUTION_RETRY_MS);
                const send = (alias: string | null): Promise<Response> =>
                    options.fetch(LOGO_CONTRIBUTION_URL, {
                        method: "POST",
                        redirect: "error",
                        cache: "no-store",
                        signal: requestSignal,
                        headers: {
                            "content-type": "application/json",
                            accept: "application/json",
                        },
                        body: JSON.stringify({
                            apiVersion: "1",
                            domain,
                            provider: input.provider,
                            ...(alias ? { merchantHash: alias } : {}),
                        }),
                    });

                // Retry with the legacy hash only when the older contract rejects this alias
                let response = await send(merchantHash);
                if (
                    merchantHash &&
                    input.brand &&
                    unsupportedAliasHash(response)
                ) {
                    await response.body?.cancel();
                    if (!(await enabled(requestSignal)) || !admitted(true))
                        return false;
                    response = await send(merchantNameHash(input.brand, 1));
                }

                // Retry transient failures on later demand and suppress terminal outcomes for a day
                if (!response.ok) {
                    await response.body?.cancel();
                    const retryable =
                        response.status >= 500 ||
                        [409, 429].includes(response.status);
                    remember(
                        attempts,
                        key,
                        clock() + (retryable ? retryDelay(response) : DAY_MS),
                    );
                    if (retryable)
                        report(
                            response.status === 429
                                ? "rate_limited"
                                : "unavailable",
                            undefined,
                            {
                                operation: "contribute",
                                stage: "response",
                                status: response.status,
                                retryAfterMs: retryDelay(response),
                            },
                        );

                    return false;
                }

                // Confirm an acknowledged contribution before allowing a fresh lookup
                const data: unknown = JSON.parse(
                    (
                        await readBounded(
                            response,
                            MAX_CONTRIBUTION_RESPONSE_BYTES,
                        )
                    ).toString("utf8"),
                );
                if (
                    !data ||
                    typeof data !== "object" ||
                    Array.isArray(data) ||
                    !("apiVersion" in data) ||
                    data.apiVersion !== "1" ||
                    !("status" in data) ||
                    !["stored", "cached"].includes(String(data.status)) ||
                    Object.keys(data).length !== 2
                )
                    throw new Error("invalid_response");
                remember(attempts, key, clock() + DAY_MS);
                attempts.delete(`read:domain=${domain}`);

                return true;
            },
            false,
        );
    };

    return {
        lookup,
        contribute,
        /** Hash only a recognized stored brand; worker aliases are deliberately never cached. */
        merchant: async (
            identity: { domain: string | null; brand: string },
            signal: AbortSignal,
        ): Promise<Logo | null> => {
            const domain = identity.domain ? logoDomain(identity.domain) : null;
            if (domain) return lookup(domain, signal);
            const merchantHash = merchantNameHash(identity.brand);
            if (!merchantHash) return null;

            const result = await lookupKey({ merchantHash }, signal);
            if (result !== LEGACY_ALIAS_MISS) return result;

            const previous = merchantNameHash(identity.brand, 1);
            if (!previous) return null;
            const legacy = await lookupKey({ merchantHash: previous }, signal);
            return legacy === LEGACY_ALIAS_MISS ? null : legacy;
        },
        /** The worker, rather than the browser, fetches and verifies new provider artwork. */
        website: async (
            domain: string,
            signal: AbortSignal,
        ): Promise<Logo | null> => {
            const cached = await lookup(domain, signal);
            if (cached) return cached;

            return (await contribute({ domain, provider: "iconhorse" }, signal))
                ? lookup(domain, signal)
                : null;
        },
        status: () => ({ lastIssue, lastIssueAt }),
        /** Stop new dispatch and drain all bounded requests before the shared network closes. */
        close: async (): Promise<void> => {
            shutdown.abort();
            await Promise.allSettled(
                [...pending.values()].map((entry) => entry.promise),
            );
            cache.clear();
            attempts.clear();
        },
    };
};

/**
 * Hashes a recognized merchant identity for the current or legacy service contract.
 *
 * @param name - The recognized merchant name.
 * @param version - The lookup contract version, defaulting to the SHA-512 representation.
 *
 * @returns The namespaced digest, or null if the normalized name is empty or too long.
 */
export const merchantNameHash = (
    name: string,
    version: 1 | 2 = 2,
): string | null => {
    const normalized = name
        .normalize("NFKC")
        .trim()
        .replace(/\s+/gu, " ")
        .toLowerCase();

    return normalized && normalized.length <= 256
        ? createHash(version === 2 ? "sha512" : "sha256")
              .update(`stash-merchant-name:v${version}\0${normalized}`)
              .digest("hex")
        : null;
};

/** Only the earlier Worker's validation response permits a legacy write retry. */
const unsupportedAliasHash = (response: Response): boolean =>
    response.status === 400 &&
    response.headers.get("x-stash-api-version") === "1" &&
    !response.headers.has("x-stash-merchant-alias");

/**
 * Validates and canonicalizes a public-looking domain before submitting it to the worker.
 *
 * @param value - The proposed hostname.
 *
 * @returns The lowercase hostname, or null for an invalid or private-looking value.
 *
 * @remarks The worker also checks the current ICANN suffix list.
 */
export const logoDomain = (value: string): string | null => {
    const domain = value.toLowerCase();

    return domain.length <= 253 &&
        !isIP(domain) &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(
            domain,
        ) &&
        !/\.(local|internal|localhost|test|invalid|example|onion)$/.test(domain)
        ? domain
        : null;
};

/** Reject oversized bodies before allocation, and release the reader on every exit. */
const readBounded = async (
    response: Response,
    limit: number,
): Promise<Buffer> => {
    if (Number(response.headers.get("content-length")) > limit) {
        await response.body?.cancel();
        throw new Error("invalid_response");
    }

    // Enforce the same limit when the response omits or understates its length
    const reader = response.body?.getReader();
    if (!reader) throw new Error("invalid_response");
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > limit) throw new Error("invalid_response");
            parts.push(value);
        }

        return Buffer.concat(parts);
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
};

/** Treat malformed retry headers conservatively and cap remote backoff at fifteen minutes. */
const retryDelay = (response: Response): number => {
    const value = response.headers.get("retry-after") ?? "";

    return /^\d{1,6}$/.test(value)
        ? Math.max(
              MIN_CONTRIBUTION_RETRY_MS,
              Math.min(MAX_CONTRIBUTION_RETRY_MS, Number(value) * 1_000),
          )
        : MIN_CONTRIBUTION_RETRY_MS;
};

/** Bound both image retention and retry bookkeeping when callers supply many domains. */
const remember = <T>(map: Map<string, T>, key: string, value: T): void => {
    map.delete(key);
    map.set(key, value);
    while (map.size > MAX_TRACKED_KEYS)
        map.delete(map.keys().next().value ?? "");
};

/** Detach cancelled callers without cancelling a shared request that still has readers. */
const join = <T>(
    entry: SharedOperation,
    signal: AbortSignal,
    fallback: T,
): Promise<T> => {
    if (signal.aborted) return Promise.resolve(fallback);
    entry.subscribers++;

    return new Promise<T>((resolve, reject) => {
        let finished = false;
        const release = (): boolean => {
            if (finished) return false;
            finished = true;
            signal.removeEventListener("abort", abort);
            entry.subscribers--;
            if (!entry.subscribers && !entry.settled) entry.controller.abort();
            return true;
        };
        const abort = (): void => {
            if (release()) resolve(fallback);
        };

        signal.addEventListener("abort", abort, { once: true });
        entry.promise.then(
            (value) => {
                if (release()) resolve(value as T);
            },
            (error) => {
                if (release()) reject(error);
            },
        );
    });
};
