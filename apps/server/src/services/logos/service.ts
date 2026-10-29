import { createHash } from "node:crypto";
import { isIP } from "node:net";

export interface Logo {
    bytes: Buffer;
    sha256: string;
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
    report?(code: LogoIssue): void;
    timeoutMs?: number;
    clock?: () => number;
}
export interface LogoContribution {
    domain: string;
    provider: "brandfetch" | "iconhorse";
    /** Recognized brand only, never a transaction descriptor. This value never leaves the process. */
    brand?: string | null;
}
/** Same v1 normalization and domain separator as the verified worker contract. */
export function merchantNameHash(name: string): string | null {
    const normalized = name
        .normalize("NFKC")
        .trim()
        .replace(/\s+/gu, " ")
        .toLowerCase();

    return normalized && normalized.length <= 256
        ? createHash("sha256")
              .update(`stash-merchant-name:v1\0${normalized}`)
              .digest("hex")
        : null;
}
/** Hostnames only. The worker additionally checks the current ICANN suffix list. */
export function logoDomain(value: string): string | null {
    const domain = value.toLowerCase();

    return domain.length <= 253 &&
        !isIP(domain) &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(
            domain,
        ) &&
        !/\.(local|internal|localhost|test|invalid|example|onion)$/.test(domain)
        ? domain
        : null;
}
async function readBounded(response: Response, limit: number): Promise<Buffer> {
    if (Number(response.headers.get("content-length")) > limit) {
        await response.body?.cancel();
        throw new Error("invalid_response");
    }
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
}
function retryDelay(response: Response): number {
    const value = response.headers.get("retry-after") ?? "";

    return /^\d{1,6}$/.test(value)
        ? Math.max(60_000, Math.min(900_000, Number(value) * 1000))
        : 60_000;
}
function remember<T>(map: Map<string, T>, key: string, value: T) {
    map.delete(key);
    map.set(key, value);
    while (map.size > 256) map.delete(map.keys().next().value ?? "");
}

/** Server-side optional shared artwork. Only fixed service origins receive domain/hash hints. */
export function createLogoService(options: LogoServiceOptions) {
    const clock = options.clock ?? Date.now;
    const shutdown = new AbortController();
    const pending = new Map<string, Promise<unknown>>();
    const cache = new Map<string, { logo: Logo; expires: number }>();
    const attempts = new Map<string, number>();
    let lastIssue: LogoIssue | null = null;
    let lastIssueAt: string | null = null;
    let minute = -1,
        day = -1,
        reads = 0,
        contributions = 0,
        dailyContributions = 0;
    const report = (code: LogoIssue) => {
        const previous = lastIssue;
        lastIssue = code;
        const previousAt = lastIssueAt ? Date.parse(lastIssueAt) : -Infinity;
        lastIssueAt = new Date(clock()).toISOString();
        // Repeated missing services must be visible without flooding the log with identities.
        if (previous !== code || clock() - previousAt >= 60_000)
            options.report?.(code);
    };
    function admitted(write: boolean) {
        const currentMinute = Math.floor(clock() / 60_000);
        const currentDay = Math.floor(clock() / 86400_000);
        if (minute !== currentMinute) {
            minute = currentMinute;
            reads = 0;
            contributions = 0;
        }
        if (day !== currentDay) {
            day = currentDay;
            dailyContributions = 0;
        }
        if (pending.size >= 8) {
            report("busy");

            return false;
        }
        if (
            write
                ? contributions >= 10 || dailyContributions >= 100
                : reads >= 120
        ) {
            report("rate_limited");

            return false;
        }
        if (write) {
            contributions++;
            dailyContributions++;
        } else reads++;

        return true;
    }
    async function enabled(signal: AbortSignal) {
        if (shutdown.signal.aborted || signal.aborted) return false;
        try {
            return await options.enabled();
        } catch {
            report("configuration_unavailable");

            return false;
        }
    }
    function run<T>(
        key: string,
        signal: AbortSignal,
        write: boolean,
        operation: (signal: AbortSignal) => Promise<T>,
        fallback: T,
    ): Promise<T> {
        const existing = pending.get(key);
        if (existing) return existing as Promise<T>;
        if (!admitted(write)) return Promise.resolve(fallback);
        const combined = AbortSignal.any([
            signal,
            shutdown.signal,
            AbortSignal.timeout(options.timeoutMs ?? 4000),
        ]);
        const work = operation(combined)
            .catch((error: unknown) => {
                if (!shutdown.signal.aborted && !signal.aborted)
                    report(
                        error instanceof Error &&
                            error.message === "invalid_response"
                            ? "invalid_response"
                            : "unavailable",
                    );

                return fallback;
            })
            .finally(() => pending.delete(key));
        pending.set(key, work);

        return work;
    }
    async function lookupKey(
        selector: { domain: string } | { merchantHash: string },
        signal: AbortSignal,
    ): Promise<Logo | null> {
        if (!(await enabled(signal))) return null;
        const key = new URLSearchParams(selector).toString();
        const hit = cache.get(key);
        if (hit && hit.expires > clock())
            return {
                ...hit.logo,
                cacheSeconds: Math.max(
                    1,
                    Math.floor((hit.expires - clock()) / 1000),
                ),
            };
        cache.delete(key);
        const existing = pending.get(`read:${key}`);
        if (existing) return existing as Promise<Logo | null>;
        if ((attempts.get(`read:${key}`) ?? 0) > clock()) return null;

        return run(
            `read:${key}`,
            signal,
            false,
            async (requestSignal) => {
                remember(attempts, `read:${key}`, clock() + 60_000);
                const response = await options.fetch(
                    `https://brandimage.usestash.net/v1/logo?${key}`,
                    {
                        redirect: "error",
                        cache: "no-store",
                        signal: requestSignal,
                        headers: { accept: "image/webp" },
                    },
                );
                if (!response.ok) {
                    await response.body?.cancel();
                    if (response.status !== 404)
                        report(
                            response.status === 429
                                ? "rate_limited"
                                : "unavailable",
                        );

                    return null;
                }
                const bytes = await readBounded(response, 65_536);
                const sha256 = createHash("sha256").update(bytes).digest("hex");
                if (
                    response.headers.get("content-type") !== "image/webp" ||
                    bytes.length < 20 ||
                    bytes.toString("ascii", 0, 4) !== "RIFF" ||
                    bytes.toString("ascii", 8, 12) !== "WEBP" ||
                    bytes.readUInt32LE(4) + 8 !== bytes.length ||
                    response.headers.get("etag") !== `"${sha256}"`
                )
                    throw new Error("invalid_response");
                const cacheControl =
                    response.headers.get("cache-control") ?? "";
                const maxAge = /(?:^|,)\s*max-age=(\d+)(?:,|$)/i.exec(
                    cacheControl,
                );
                const ttl =
                    "domain" in selector &&
                    !/no-store|no-cache|private/i.test(cacheControl)
                        ? Math.min(300, Number(maxAge?.[1] ?? 0)) * 1000
                        : 0;
                const logo: Logo = {
                    bytes,
                    sha256,
                    contentType: "image/webp",
                    cacheSeconds: ttl / 1000,
                };
                if (ttl > 0)
                    remember(cache, key, { logo, expires: clock() + ttl });
                attempts.delete(`read:${key}`);

                return logo;
            },
            null,
        );
    }
    async function lookup(input: string, signal: AbortSignal) {
        const domain = logoDomain(input);

        return domain ? lookupKey({ domain }, signal) : null;
    }
    async function contribute(
        input: LogoContribution,
        signal: AbortSignal,
    ): Promise<boolean> {
        const domain = logoDomain(input.domain);
        if (!domain || !(await enabled(signal))) return false;
        try {
            if (await options.isPro()) return false;
        } catch {
            report("configuration_unavailable");

            return false;
        }
        const merchantHash =
            input.provider === "brandfetch" && input.brand
                ? merchantNameHash(input.brand)
                : null;
        const key = `write:${input.provider}:${domain}:${merchantHash ?? ""}`;
        const existing = pending.get(key);
        if (existing) return existing as Promise<boolean>;
        if ((attempts.get(key) ?? 0) > clock()) return false;

        return run(
            key,
            signal,
            true,
            async (requestSignal) => {
                remember(attempts, key, clock() + 60_000);
                const response = await options.fetch(
                    "https://ingest.usestash.net/v1/logos",
                    {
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
                            ...(merchantHash ? { merchantHash } : {}),
                        }),
                    },
                );
                if (!response.ok) {
                    await response.body?.cancel();
                    const retryable =
                        response.status >= 500 ||
                        [409, 429].includes(response.status);
                    remember(
                        attempts,
                        key,
                        clock() +
                            (retryable ? retryDelay(response) : 86400_000),
                    );
                    if (retryable)
                        report(
                            response.status === 429
                                ? "rate_limited"
                                : "unavailable",
                        );

                    return false;
                }
                const data: unknown = JSON.parse(
                    (await readBounded(response, 1024)).toString("utf8"),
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
                remember(attempts, key, clock() + 86400_000);
                attempts.delete(`read:domain=${domain}`);

                return true;
            },
            false,
        );
    }

    return {
        lookup,
        contribute,
        async merchant(
            identity: { domain: string | null; brand: string },
            signal: AbortSignal,
        ) {
            const domain = identity.domain ? logoDomain(identity.domain) : null;
            if (domain) return lookup(domain, signal);
            const merchantHash = merchantNameHash(identity.brand);

            return merchantHash ? lookupKey({ merchantHash }, signal) : null;
        },
        async website(domain: string, signal: AbortSignal) {
            const cached = await lookup(domain, signal);
            if (cached) return cached;

            return (await contribute({ domain, provider: "iconhorse" }, signal))
                ? lookup(domain, signal)
                : null;
        },
        status: () => ({ lastIssue, lastIssueAt }),
        async close() {
            shutdown.abort();
            await Promise.allSettled([...pending.values()]);
            cache.clear();
            attempts.clear();
        },
    };
}
