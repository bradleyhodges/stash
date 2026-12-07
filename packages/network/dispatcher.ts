import { Dispatcher, Pool } from "undici";
import type { NetworkDns } from "./dns";
import type { NetworkPolicy } from "./settings";
import { selectTlsPolicy, type TlsPolicySelection } from "./tls";

const MAX_ORIGINS = 64;
const MAX_REQUESTS_PER_ORIGIN = 64;

const CONNECTIONS_PER_ORIGIN = 8;
const KEEP_ALIVE_TIMEOUT_MS = 10_000;
const KEEP_ALIVE_MAX_TIMEOUT_MS = 30_000;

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
        private readonly tlsPolicy?: TlsPolicySelection,
    ) {
        super();
    }

    /**
     * Dispatch a request through a pool for the request's canonical origin.
     *
     * @param options - The origin and request options supplied by Undici.
     * @param handler - The consumer of request and response events.
     *
     * @returns Whether the pool can accept more work immediately.
     *
     * @throws {Error} If the origin is disallowed or a pool limit prevents dispatch.
     */
    override dispatch(
        options: Dispatcher.DispatchOptions,
        handler: Dispatcher.DispatchHandler,
    ): boolean {
        // Reject work after shutdown or an incomplete pool cleanup
        if (this.isClosed)
            throw new Error("The instance network client is closed.");

        if (this.closeFailure)
            throw new Error(
                "An instance network connection pool failed to close.",
                {
                    cause: this.closeFailure,
                },
            );

        // Use the original origin for HTTP and TLS identity even with custom DNS
        const origin = new URL(String(options.origin));
        if (!["http:", "https:"].includes(origin.protocol))
            throw new Error(
                "The instance network client requires HTTP or HTTPS.",
            );

        if (this.policy.forceIpv4 && origin.hostname.startsWith("["))
            throw new Error(
                "IPv6 destinations are disabled by the instance network settings.",
            );

        // Create pools on demand while bounding the number of active origins
        const key = origin.origin;
        let pool = this.pools.get(key);
        if (!pool) {
            if (this.pools.size >= MAX_ORIGINS) this.evictIdlePool();

            const tls =
                origin.protocol === "https:"
                    ? selectTlsPolicy(this.tlsPolicy, key)
                    : undefined;
            pool = new Pool(key, {
                connections: CONNECTIONS_PER_ORIGIN,
                pipelining: 1,
                keepAliveTimeout: KEEP_ALIVE_TIMEOUT_MS,
                keepAliveMaxTimeout: KEEP_ALIVE_MAX_TIMEOUT_MS,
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
                    // Dedicated TLS policies require certificate checks even after a process-wide opt-out
                    rejectUnauthorized: tls ? true : undefined,
                },
            });
        }

        // Refresh the origin's eviction order before checking queue capacity
        this.pools.delete(key);
        this.pools.set(key, pool);
        if (pool.stats.size >= MAX_REQUESTS_PER_ORIGIN)
            throw new Error("The instance network connection queue is full.");

        let finished = false;

        /** Release the request once even if a consumer's terminal handler throws. */
        const finish = (): void => {
            if (finished) return;

            finished = true;
            this.activeRequests -= 1;
            this.onActivity();
        };

        // Keep the handler's receiver when forwarding events that may access private state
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

        // Acquire the request before dispatch because the handler can complete synchronously
        this.activeRequests += 1;
        try {
            return pool.dispatch(options, tracked);
        } catch (error) {
            finish();
            throw error;
        }
    }

    /**
     * Retire the least recently used idle pool to make room for another origin.
     *
     * @throws {Error} If all pools are in use or too many are still closing.
     */
    private evictIdlePool(): void {
        // Count pools still releasing sockets separately from live origins
        if (this.closingPools.size >= MAX_ORIGINS)
            throw new Error(
                "The instance network connection limit has been reached.",
            );

        const idle = [...this.pools].find(([, pool]) => pool.stats.size === 0);
        if (!idle)
            throw new Error(
                "The instance network origin limit has been reached.",
            );

        // Track asynchronous cleanup so shutdown can surface failures
        this.pools.delete(idle[0]);
        const closing = idle[1]
            .close()
            .catch((error: unknown) => {
                this.closeFailure ??= error;
            })
            .finally(() => this.closingPools.delete(closing));
        this.closingPools.add(closing);
    }

    /**
     * Close every connection pool after the owner has drained active requests.
     *
     * @throws {Error} If any pool fails to close, including an evicted pool.
     */
    async shutdown(): Promise<void> {
        this.isClosed = true;

        // Wait for both already-evicted pools and those still indexed by origin
        await Promise.all([
            ...this.closingPools,
            ...[...this.pools.values()].map((pool) => pool.close()),
        ]);
        this.pools.clear();

        if (this.closeFailure)
            throw new Error(
                "An instance network connection pool failed to close.",
                {
                    cause: this.closeFailure,
                },
            );
    }
}
