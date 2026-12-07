import type { Agent as HttpsAgent } from "node:https";
import { Dispatcher1Wrapper } from "undici";
import { NetworkDispatcher } from "./dispatcher";
import { type DnsDependencies, NetworkDns } from "./dns";
import { NetworkHttpsAgent } from "./https-agent";
import {
    type NetworkPolicy,
    type NetworkSettings,
    networkPolicy,
} from "./settings";
import type { TlsPolicySelection } from "./tls";

const MAX_RETIRED_CONFIGURATIONS = 4;

const MAX_SDK_OPERATIONS = 64;

const SETTINGS_LOAD_TIMEOUT_MS = 30_000;

export interface ConfiguredHttpsOptions {
    agent: HttpsAgent;
    /** Milliseconds, matching Node HTTP and web-push options. */
    timeout: number;
    signal: AbortSignal;
}

interface NetworkClient {
    fetch: (
        input: string | URL | Request,
        init?: RequestInit,
    ) => Promise<Response>;
    withHttpsAgent: <T>(
        operation: (options: ConfiguredHttpsOptions) => Promise<T>,
        signal?: AbortSignal,
    ) => Promise<T>;
    close: () => Promise<void>;
}

/**
 * Create an isolated network client that applies settings changes atomically.
 *
 * Concurrent calls share a settings read. Existing operations finish on the
 * snapshot they started with.
 *
 * @param loadSettings - Read the current network columns from storage.
 * @param dependencies - Optional resolver and clock overrides.
 * @param tlsPolicy - Optional TLS override or origin-specific selector.
 *
 * @returns The client operations and a graceful shutdown function.
 */
export const createNetworkClient = (
    loadSettings: () => Promise<NetworkSettings>,
    dependencies?: DnsDependencies,
    tlsPolicy?: TlsPolicySelection,
): NetworkClient => {
    let current: { key: string; runtime: NetworkRuntime } | undefined;
    let loading: Promise<NetworkRuntime> | undefined;
    let closed = false;
    let cleanupFailure: unknown;
    const retiring = new Set<Promise<void>>();

    /**
     * Track a retired runtime until it drains and record any shutdown failure.
     *
     * @param runtime - The snapshot that will no longer accept new operations.
     */
    const retire = (runtime: NetworkRuntime): void => {
        const closing = runtime
            .retire()
            .catch((error: unknown) => {
                cleanupFailure ??= error;
            })
            .finally(() => retiring.delete(closing));
        retiring.add(closing);
    };

    /**
     * Share the current settings read and replace the runtime when its policy changes.
     *
     * @returns The runtime for the latest validated settings.
     *
     * @throws {Error} Through the returned promise when settings cannot be loaded
     * or the existing runtimes cannot accept another configuration.
     */
    const getRuntime = (): Promise<NetworkRuntime> => {
        if (closed)
            return Promise.reject(
                new Error("The instance network client is closed."),
            );

        if (cleanupFailure)
            return Promise.reject(
                new Error(
                    "An instance network configuration failed to close.",
                    {
                        cause: cleanupFailure,
                    },
                ),
            );

        // Concurrent requests must agree on which settings snapshot is current
        if (!loading) {
            loading = abortable(
                Promise.resolve().then(loadSettings),
                AbortSignal.timeout(SETTINGS_LOAD_TIMEOUT_MS),
            )
                .then((settings) => {
                    if (closed)
                        throw new Error(
                            "The instance network client is closed.",
                        );

                    // Reuse all sockets and cache entries when the policy is unchanged
                    const policy = networkPolicy(settings);
                    const key = JSON.stringify(policy);
                    if (!current || current.key !== key) {
                        if (retiring.size >= MAX_RETIRED_CONFIGURATIONS)
                            throw new Error(
                                "Previous instance network configurations are still draining.",
                            );

                        // Swap runtimes without interrupting consumers of the old snapshot
                        const runtime = new NetworkRuntime(
                            policy,
                            dependencies,
                            tlsPolicy,
                        );
                        if (current) retire(current.runtime);
                        current = { key, runtime };
                    }

                    return current.runtime;
                })
                .finally(() => {
                    loading = undefined;
                });
        }

        return loading;
    };

    /**
     * Wait for settings without extending the caller's cancellation window.
     *
     * @param operation - The operation that will acquire the runtime lease.
     * @param callerSignal - An optional earlier cancellation signal.
     *
     * @returns The result of the operation.
     */
    const loadAndRun = <T>(
        operation: (runtime: NetworkRuntime) => Promise<T>,
        callerSignal?: AbortSignal | null,
    ): Promise<T> => {
        const waitingSignal = requestSignal(
            SETTINGS_LOAD_TIMEOUT_MS,
            callerSignal,
        );

        return new Promise<T>((resolve, reject) => {
            const onAbort = (): void => reject(waitingSignal.reason);
            waitingSignal.addEventListener("abort", onAbort, { once: true });

            // Acquire the runtime lease before a later settings read can retire it
            getRuntime()
                .then((runtime) => {
                    waitingSignal.removeEventListener("abort", onAbort);
                    waitingSignal.throwIfAborted();
                    if (closed)
                        throw new Error(
                            "The instance network client is closed.",
                        );

                    resolve(operation(runtime));
                }, reject)
                .catch(reject)
                .finally(() => {
                    waitingSignal.removeEventListener("abort", onAbort);
                });

            if (waitingSignal.aborted) onAbort();
        });
    };

    return {
        /** The timeout remains attached until the streamed response body completes. */
        fetch: async (
            input: string | URL | Request,
            init?: RequestInit,
        ): Promise<Response> => {
            const signal =
                init?.signal ??
                (input instanceof Request ? input.signal : undefined);
            signal?.throwIfAborted();

            return loadAndRun((runtime) => runtime.fetch(input, init), signal);
        },

        /** Own the SDK's agent until completion; deadline/abort also destroys its sockets. */
        withHttpsAgent: async <T>(
            operation: (options: ConfiguredHttpsOptions) => Promise<T>,
            signal?: AbortSignal,
        ): Promise<T> => {
            signal?.throwIfAborted();

            return loadAndRun(
                (runtime) => runtime.withHttpsAgent(operation, signal),
                signal,
            );
        },

        /** Stop accepting work and drain existing operations before releasing DNS/pools. */
        close: async (): Promise<void> => {
            closed = true;

            // Finish any settings read so it cannot publish a new runtime after shutdown
            await loading?.catch(() => undefined);
            if (current) {
                retire(current.runtime);
                current = undefined;
            }

            // Report errors from pool shutdown after every retirement has settled
            await Promise.all(retiring);
            if (cleanupFailure)
                throw new Error(
                    "An instance network configuration failed to close.",
                    {
                        cause: cleanupFailure,
                    },
                );
        },
    };
};

/**
 * Combine the instance deadline with an optional caller signal.
 *
 * @param timeoutMs - The instance timeout in milliseconds.
 * @param signal - The signal that may cancel the operation earlier.
 *
 * @returns A signal that aborts when either limit is reached.
 */
const requestSignal = (
    timeoutMs: number,
    signal?: AbortSignal | null,
): AbortSignal => {
    const timeout = AbortSignal.timeout(timeoutMs);

    return signal ? AbortSignal.any([signal, timeout]) : timeout;
};

/**
 * Let cancellation settle the caller's promise before the operation completes.
 *
 * @param operation - The already-started operation to observe.
 * @param signal - The source of the cancellation reason.
 *
 * @returns A promise that settles with the operation or the abort reason.
 */
const abortable = <T>(
    operation: Promise<T>,
    signal: AbortSignal,
): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
        const onAbort = (): void => reject(signal.reason);
        signal.addEventListener("abort", onAbort, { once: true });

        // Observe settlement after abort so a later rejection remains handled
        operation.then(resolve, reject).finally(() => {
            signal.removeEventListener("abort", onAbort);
        });

        if (signal.aborted) onAbort();
    });
};

/** Own the connection and DNS resources for one validated settings snapshot. */
class NetworkRuntime {
    readonly dns: NetworkDns;
    readonly dispatcher: NetworkDispatcher;
    private readonly fetchDispatcher: Dispatcher1Wrapper;
    private leases = 0;
    private sdkOperations = 0;
    private retiring = false;
    private closing = false;
    private readonly drained: Promise<void>;
    private resolveDrained!: () => void;
    private rejectDrained!: (error: unknown) => void;

    constructor(
        readonly policy: NetworkPolicy,
        dependencies?: DnsDependencies,
        private readonly tlsPolicy?: TlsPolicySelection,
    ) {
        this.dns = new NetworkDns(policy, dependencies);
        this.dispatcher = new NetworkDispatcher(
            policy,
            this.dns,
            () => this.maybeClose(),
            tlsPolicy,
        );

        // Adapt native fetch's v1 handlers to the installed Undici dispatcher
        this.fetchDispatcher = new Dispatcher1Wrapper(this.dispatcher);
        this.drained = new Promise((resolve, reject) => {
            this.resolveDrained = resolve;
            this.rejectDrained = reject;
        });
    }

    /**
     * Dispatch a native fetch while holding a lease on this settings snapshot.
     *
     * @param input - The URL or request passed to native fetch.
     * @param init - Optional request overrides, including a caller signal.
     *
     * @returns The native response with its body deadline still attached.
     */
    async fetch(
        input: string | URL | Request,
        init?: RequestInit,
    ): Promise<Response> {
        this.leases += 1;
        try {
            // Apply the instance deadline even when the input carries a signal
            const inheritedSignal =
                input instanceof Request ? input.signal : undefined;
            const signal = requestSignal(
                this.policy.timeoutMs,
                init?.signal ?? inheritedSignal,
            );
            signal.throwIfAborted();

            // Preserve Next's fetch instrumentation and the original origin identity
            const options: RequestInit & { dispatcher: Dispatcher1Wrapper } = {
                ...init,
                signal,
                dispatcher: this.fetchDispatcher,
            };

            return await globalThis.fetch(input, options);
        } finally {
            this.leases -= 1;
            this.maybeClose();
        }
    }

    /**
     * Run an SDK call with sockets that belong only to this operation.
     *
     * @param operation - The SDK call that receives the configured agent.
     * @param callerSignal - An optional earlier cancellation signal.
     *
     * @returns The result of the SDK call.
     *
     * @throws {Error} If the active SDK limit is reached or the call fails or aborts.
     */
    async withHttpsAgent<T>(
        operation: (options: ConfiguredHttpsOptions) => Promise<T>,
        callerSignal?: AbortSignal,
    ): Promise<T> {
        if (this.sdkOperations >= MAX_SDK_OPERATIONS)
            throw new Error(
                "The instance network SDK operation limit has been reached.",
            );

        // Check the combined deadline before allocating operation-owned sockets
        const signal = requestSignal(this.policy.timeoutMs, callerSignal);
        signal.throwIfAborted();
        const agent = new NetworkHttpsAgent(
            this.policy,
            this.dns,
            signal,
            this.tlsPolicy,
        );

        // Keep the runtime alive until the SDK call releases its sockets
        this.leases += 1;
        this.sdkOperations += 1;
        try {
            return await abortable(
                Promise.resolve().then(() =>
                    operation({
                        agent,
                        timeout: this.policy.timeoutMs,
                        signal,
                    }),
                ),
                signal,
            );
        } finally {
            agent.destroy();
            this.sdkOperations -= 1;
            this.leases -= 1;
            this.maybeClose();
        }
    }

    /** Begin retirement and resolve after active work and pool shutdown finish. */
    retire(): Promise<void> {
        this.retiring = true;
        this.maybeClose();

        return this.drained;
    }

    /** Close the retired runtime after its operations and streamed bodies drain. */
    private maybeClose(): void {
        if (
            !this.retiring ||
            this.closing ||
            this.leases !== 0 ||
            this.dispatcher.activeRequests !== 0
        )
            return;

        // Let pool shutdown complete before releasing its resolver
        this.closing = true;
        this.dispatcher
            .shutdown()
            .then(this.resolveDrained, this.rejectDrained)
            .finally(() => this.dns.close());
    }
}
