import type {
    LookupAddress,
    LookupAllOptions,
    LookupOptions,
    RecordWithTtl,
} from "node:dns";
import { lookup, Resolver } from "node:dns/promises";
import { isIP, type LookupFunction } from "node:net";

import type { NetworkPolicy } from "./settings";

const MAX_CACHE_ENTRIES = 1024;
const MAX_PENDING_LOOKUPS = 256;
const SYSTEM_LOOKUP_TTL = 60;

interface Answer {
    addresses: LookupAddress[];
    ttl: number;
}

interface CachedAnswer {
    answer: Answer;
    expiresAt: number;
}

/** Injectable resolver boundary for local DNS tests without changing global DNS. */
export interface DnsDependencies {
    resolver?: Pick<Resolver, "resolve4" | "resolve6" | "cancel">;
    systemLookup?: (
        hostname: string,
        options: LookupAllOptions,
    ) => Promise<LookupAddress[]>;
    now?: () => number;
}

function dnsError(code: string): NodeJS.ErrnoException {
    return Object.assign(new Error(`DNS resolution failed (${code}).`), {
        code,
    });
}

function familyOf(options: LookupOptions, forceIpv4: boolean): 0 | 4 | 6 {
    if (forceIpv4) {
        return 4;
    }

    return options.family === 4 || options.family === "IPv4"
        ? 4
        : options.family === 6 || options.family === "IPv6"
          ? 6
          : 0;
}

function isAbsent(error: unknown): boolean {
    return (
        error instanceof Error &&
        "code" in error &&
        (error.code === "ENODATA" || error.code === "ENOTFOUND")
    );
}

/**
 * A snapshot-scoped lookup with bounded TTL/LRU caching and in-flight deduplication.
 * System lookup preserves hosts-file and split-DNS behavior. Its TTL is unavailable,
 * so those answers use 60 seconds, clamped by the configured TTL limits.
 */
export class NetworkDns {
    private readonly cache = new Map<string, CachedAnswer>();
    private readonly pending = new Map<string, Promise<Answer>>();
    private readonly resolver: NonNullable<DnsDependencies["resolver"]>;
    private readonly systemLookup: NonNullable<DnsDependencies["systemLookup"]>;
    private readonly now: () => number;
    private closed = false;

    constructor(
        private readonly policy: NetworkPolicy,
        dependencies: DnsDependencies = {},
    ) {
        if (dependencies.resolver) {
            this.resolver = dependencies.resolver;
        } else {
            const resolver = new Resolver({
                timeout: Math.min(policy.timeoutMs, 5000),
                tries: 2,
            });
            if (policy.customDns) {
                resolver.setServers(policy.servers);
            }
            this.resolver = resolver;
        }
        this.systemLookup = dependencies.systemLookup ?? lookup;
        this.now = dependencies.now ?? Date.now;
    }

    /** Node-compatible callback, including its multi-address Happy Eyeballs mode. */
    readonly lookup: LookupFunction = (hostname, options, callback) => {
        this.resolve(hostname, options).then(
            (addresses) => {
                if (options.all) {
                    callback(null, addresses);
                } else {
                    callback(null, addresses[0].address, addresses[0].family);
                }
            },
            (error: unknown) => {
                callback(
                    error instanceof Error ? error : dnsError("EAI_FAIL"),
                    "",
                    0,
                );
            },
        );
    };

    /** Resolve with one settings snapshot; never fall back from custom to system DNS. */
    async resolve(
        hostname: string,
        options: LookupOptions = {},
    ): Promise<LookupAddress[]> {
        if (this.closed) {
            throw dnsError("ECANCELLED");
        }
        const host = hostname.toLowerCase().replace(/\.$/, "");
        const family = familyOf(options, this.policy.forceIpv4);
        const literal = isIP(host);
        if (literal) {
            if (family && literal !== family) {
                throw dnsError("EAI_ADDRFAMILY");
            }

            return [{ address: host, family: literal }];
        }
        // localhost never needs a query to an external resolver.
        if (host === "localhost" || host.endsWith(".localhost")) {
            return family === 6
                ? [{ address: "::1", family: 6 }]
                : [{ address: "127.0.0.1", family: 4 }];
        }

        const key = JSON.stringify([host, family, options.hints ?? 0]);
        const cached = this.cache.get(key);
        let answer: Answer;
        if (cached && cached.expiresAt > this.now()) {
            this.cache.delete(key);
            this.cache.set(key, cached);
            answer = cached.answer;
        } else {
            this.cache.delete(key);
            answer = await this.query(key, host, family, options);
        }
        // Never hand the cached array to a socket implementation that may reorder it.
        const addresses = answer.addresses.map((address) => ({ ...address }));
        if (options.order === "ipv6first") {
            addresses.sort((a, b) => b.family - a.family);
        } else if (
            options.order === "ipv4first" ||
            options.verbatim === false
        ) {
            addresses.sort((a, b) => a.family - b.family);
        }

        return addresses;
    }

    private query(
        key: string,
        host: string,
        family: 0 | 4 | 6,
        options: LookupOptions,
    ): Promise<Answer> {
        const existing = this.pending.get(key);
        if (existing) {
            return existing;
        }
        if (this.pending.size >= MAX_PENDING_LOOKUPS) {
            return Promise.reject(dnsError("EBUSY"));
        }
        const request = this.queryUncached(host, family, options)
            .then((answer) => {
                const minimum = Math.max(answer.ttl, this.policy.minTtl);
                const ttl =
                    this.policy.maxTtl === -1
                        ? minimum
                        : Math.min(minimum, this.policy.maxTtl);
                if (this.policy.cache && ttl > 0 && !this.closed) {
                    if (this.cache.size >= MAX_CACHE_ENTRIES) {
                        const oldest = this.cache.keys().next().value;
                        if (oldest !== undefined) {
                            this.cache.delete(oldest);
                        }
                    }
                    this.cache.set(key, {
                        answer,
                        expiresAt: this.now() + ttl * 1000,
                    });
                }

                return answer;
            })
            .finally(() => this.pending.delete(key));
        this.pending.set(key, request);

        return request;
    }

    private async queryUncached(
        host: string,
        family: 0 | 4 | 6,
        options: LookupOptions,
    ): Promise<Answer> {
        if (!this.policy.customDns) {
            const addresses = await this.systemLookup(host, {
                all: true,
                family,
                hints: options.hints,
                verbatim: true,
            });
            if (addresses.length === 0) {
                throw dnsError("ENOTFOUND");
            }

            return { addresses, ttl: SYSTEM_LOOKUP_TTL };
        }

        const queries: Promise<{ records: RecordWithTtl[]; family: number }>[] =
            [];
        if (family !== 6) {
            queries.push(
                this.resolver
                    .resolve4(host, { ttl: true })
                    .then((records) => ({ records, family: 4 })),
            );
        }
        if (family !== 4) {
            queries.push(
                this.resolver
                    .resolve6(host, { ttl: true })
                    .then((records) => ({ records, family: 6 })),
            );
        }
        const results = await Promise.allSettled(queries);
        const addresses: LookupAddress[] = [];
        let ttl = Number.POSITIVE_INFINITY;
        for (const result of results) {
            if (result.status === "fulfilled") {
                for (const record of result.value.records) {
                    addresses.push({
                        address: record.address,
                        family: result.value.family,
                    });
                    ttl = Math.min(ttl, record.ttl);
                }
            }
        }
        if (!addresses.length) {
            const failure = results.find(
                (result) =>
                    result.status === "rejected" && !isAbsent(result.reason),
            );
            if (failure?.status === "rejected") {
                throw failure.reason;
            }
            throw dnsError("ENOTFOUND");
        }

        return { addresses, ttl };
    }

    /** Cancel outstanding DNS queries and discard all cached answers on retirement. */
    close(): void {
        this.closed = true;
        this.cache.clear();
        this.resolver.cancel();
    }
}
