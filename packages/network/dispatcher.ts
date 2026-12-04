import type { ConnectionOptions } from "node:tls";

import { Dispatcher, Pool } from "undici";

import type { NetworkDns } from "./dns";
import type { NetworkPolicy } from "./settings";

const MAX_ORIGINS = 64;
const MAX_REQUESTS_PER_ORIGIN = 64;

/** Restrict protocol negotiation and require peer verification for HTTPS. */
export type FetchTlsPolicy = Pick<
    ConnectionOptions,
    "ciphers" | "ecdhCurve" | "minVersion"
>;

/** Bound live origins and queued requests independently of Undici's connection pools. */
export class NetworkDispatcher extends Dispatcher {
    private readonly pools = new Map<string, Pool>();
    private readonly closingPools = new Set<Promise<void>>();
    private closeFailure: unknown;
    private isClosed = false;
    activeRequests = 0;

    constructor(
        private readonly policy: NetworkPolicy,
        private readonly dns: NetworkDns,
        private readonly onActivity: () => void,
        private readonly fetchTls?: FetchTlsPolicy,
    ) {
        super();
    }

    override dispatch(
        options: Dispatcher.DispatchOptions,
        handler: Dispatcher.DispatchHandler,
    ): boolean {
        if (this.isClosed) {
            throw new Error("The instance network client is closed.");
        }
        if (this.closeFailure) {
            throw new Error(
                "An instance network connection pool failed to close.",
                {
                    cause: this.closeFailure,
                },
            );
        }
        const origin = new URL(String(options.origin));
        if (!["http:", "https:"].includes(origin.protocol)) {
            throw new Error(
                "The instance network client requires HTTP or HTTPS.",
            );
        }
        if (this.policy.forceIpv4 && origin.hostname.startsWith("[")) {
            throw new Error(
                "IPv6 destinations are disabled by the instance network settings.",
            );
        }
        const key = origin.origin;
        let pool = this.pools.get(key);
        if (!pool) {
            if (this.pools.size >= MAX_ORIGINS) {
                this.evictIdlePool();
            }
            const tls =
                origin.protocol === "https:" ? this.fetchTls : undefined;
            pool = new Pool(key, {
                connections: 8,
                pipelining: 1,
                keepAliveTimeout: 10_000,
                keepAliveMaxTimeout: 30_000,
                headersTimeout: this.policy.timeoutMs,
                bodyTimeout: this.policy.timeoutMs,
                connect: {
                    lookup: this.dns.lookup,
                    family: this.policy.forceIpv4 ? 4 : undefined,
                    autoSelectFamily: !this.policy.forceIpv4,
                    timeout: this.policy.timeoutMs,
                    minVersion: tls?.minVersion,
                    ciphers: tls?.ciphers,
                    ecdhCurve: tls?.ecdhCurve,
                    // A process-wide opt-out must not bypass a dedicated TLS policy.
                    rejectUnauthorized: tls ? true : undefined,
                },
            });
        }
        this.pools.delete(key);
        this.pools.set(key, pool);
        if (pool.stats.size >= MAX_REQUESTS_PER_ORIGIN) {
            throw new Error("The instance network connection queue is full.");
        }

        let finished = false;
        const finish = () => {
            if (!finished) {
                finished = true;
                this.activeRequests -= 1;
                this.onActivity();
            }
        };
        // Handlers may define prototype methods and hold private state;
        // forwarding must preserve their original receiver.
        const tracked: Dispatcher.DispatchHandler = {
            onRequestStart: handler.onRequestStart?.bind(handler),
            onResponseStart: handler.onResponseStart?.bind(handler),
            onResponseData: handler.onResponseData?.bind(handler),
            onResponseStarted: handler.onResponseStarted?.bind(handler),
            onBodySent: handler.onBodySent?.bind(handler),
            onRequestSent: handler.onRequestSent?.bind(handler),
            onRequestUpgrade: (controller, statusCode, headers, socket) => {
                try {
                    handler.onRequestUpgrade?.(
                        controller,
                        statusCode,
                        headers,
                        socket,
                    );
                } finally {
                    finish();
                }
            },
            onResponseEnd: (controller, trailers) => {
                try {
                    handler.onResponseEnd?.(controller, trailers);
                } finally {
                    finish();
                }
            },
            onResponseError: (controller, error) => {
                try {
                    if (!handler.onResponseError) throw error;
                    handler.onResponseError(controller, error);
                } finally {
                    finish();
                }
            },
        };
        this.activeRequests += 1;
        try {
            return pool.dispatch(options, tracked);
        } catch (error) {
            finish();
            throw error;
        }
    }

    private evictIdlePool(): void {
        // Bound pools still releasing sockets, as well as the live origin map.
        if (this.closingPools.size >= MAX_ORIGINS) {
            throw new Error(
                "The instance network connection limit has been reached.",
            );
        }
        const idle = [...this.pools].find(([, pool]) => pool.stats.size === 0);
        if (!idle) {
            throw new Error(
                "The instance network origin limit has been reached.",
            );
        }
        this.pools.delete(idle[0]);
        const closing = idle[1]
            .close()
            .catch((error: unknown) => {
                this.closeFailure ??= error;
            })
            .finally(() => this.closingPools.delete(closing));
        this.closingPools.add(closing);
    }

    /** Called only after all fetch dispatches and SDK operations have drained. */
    async shutdown(): Promise<void> {
        this.isClosed = true;
        await Promise.all([
            ...this.closingPools,
            ...[...this.pools.values()].map((pool) => pool.close()),
        ]);
        this.pools.clear();
        if (this.closeFailure) {
            throw new Error(
                "An instance network connection pool failed to close.",
                {
                    cause: this.closeFailure,
                },
            );
        }
    }
}
