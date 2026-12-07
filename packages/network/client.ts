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

export interface ConfiguredHttpsOptions {
    agent: HttpsAgent;
    /** Milliseconds, matching Node HTTP and web-push options. */
    timeout: number;
    signal: AbortSignal;
}

/** Preserve a caller's earlier abort while imposing the instance's absolute deadline. */
function requestSignal(
    timeoutMs: number,
    signal?: AbortSignal | null,
): AbortSignal {
    const timeout = AbortSignal.timeout(timeoutMs);

    return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(signal.reason);
        signal.addEventListener("abort", onAbort, { once: true });
        operation.then(resolve, reject).finally(() => {
            signal.removeEventListener("abort", onAbort);
        });
        if (signal.aborted) {
            onAbort();
        }
    });
}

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
        // Node's native fetch still uses v1 handlers; keep its instrumentation
        // while adapting callbacks and backpressure to the installed Undici API.
        this.fetchDispatcher = new Dispatcher1Wrapper(this.dispatcher);
        this.drained = new Promise((resolve, reject) => {
            this.resolveDrained = resolve;
            this.rejectDrained = reject;
        });
    }

    async fetch(
        input: string | URL | Request,
        init?: RequestInit,
    ): Promise<Response> {
        this.leases += 1;
        try {
            const inheritedSignal =
                input instanceof Request ? input.signal : undefined;
            const signal = requestSignal(
                this.policy.timeoutMs,
                init?.signal ?? inheritedSignal,
            );
            signal.throwIfAborted();
            // Native fetch keeps Next's instrumentation and native Request/Response objects.
            // Supplying a dispatcher changes socket lookup, never URL/Host/TLS identity.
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

    async withHttpsAgent<T>(
        operation: (options: ConfiguredHttpsOptions) => Promise<T>,
        callerSignal?: AbortSignal,
    ): Promise<T> {
        if (this.sdkOperations >= MAX_SDK_OPERATIONS) {
            throw new Error(
                "The instance network SDK operation limit has been reached.",
            );
        }
        const signal = requestSignal(this.policy.timeoutMs, callerSignal);
        signal.throwIfAborted();
        const agent = new NetworkHttpsAgent(
            this.policy,
            this.dns,
            signal,
            this.tlsPolicy,
        );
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

    retire(): Promise<void> {
        this.retiring = true;
        this.maybeClose();

        return this.drained;
    }

    private maybeClose(): void {
        if (
            this.retiring &&
            !this.closing &&
            this.leases === 0 &&
            this.dispatcher.activeRequests === 0
        ) {
            this.closing = true;
            this.dispatcher
                .shutdown()
                .then(this.resolveDrained, this.rejectDrained)
                .finally(() => this.dns.close());
        }
    }
}

/**
 * Create an isolated network client. Loading is coalesced to prevent out-of-order
 * settings snapshots; new settings take effect atomically for the next operation.
 */
export function createNetworkClient(
    loadSettings: () => Promise<NetworkSettings>,
    dependencies?: DnsDependencies,
    tlsPolicy?: TlsPolicySelection,
) {
    let current: { key: string; runtime: NetworkRuntime } | undefined;
    let loading: Promise<NetworkRuntime> | undefined;
    let closed = false;
    let cleanupFailure: unknown;
    const retiring = new Set<Promise<void>>();

    function retire(runtime: NetworkRuntime): void {
        const closing = runtime
            .retire()
            .catch((error: unknown) => {
                cleanupFailure ??= error;
            })
            .finally(() => retiring.delete(closing));
        retiring.add(closing);
    }

    function getRuntime(): Promise<NetworkRuntime> {
        if (closed) {
            return Promise.reject(
                new Error("The instance network client is closed."),
            );
        }
        if (cleanupFailure) {
            return Promise.reject(
                new Error(
                    "An instance network configuration failed to close.",
                    {
                        cause: cleanupFailure,
                    },
                ),
            );
        }
        if (!loading) {
            loading = abortable(
                Promise.resolve().then(loadSettings),
                AbortSignal.timeout(30_000),
            )
                .then((settings) => {
                    if (closed) {
                        throw new Error(
                            "The instance network client is closed.",
                        );
                    }
                    const policy = networkPolicy(settings);
                    const key = JSON.stringify(policy);
                    if (!current || current.key !== key) {
                        if (retiring.size >= MAX_RETIRED_CONFIGURATIONS) {
                            throw new Error(
                                "Previous instance network configurations are still draining.",
                            );
                        }
                        const runtime = new NetworkRuntime(
                            policy,
                            dependencies,
                            tlsPolicy,
                        );
                        if (current) {
                            retire(current.runtime);
                        }
                        current = { key, runtime };
                    }

                    return current.runtime;
                })
                .finally(() => {
                    loading = undefined;
                });
        }

        return loading;
    }

    function loadAndRun<T>(
        operation: (runtime: NetworkRuntime) => Promise<T>,
        callerSignal?: AbortSignal | null,
    ): Promise<T> {
        const waitingSignal = requestSignal(30_000, callerSignal);

        return new Promise<T>((resolve, reject) => {
            const onAbort = () => reject(waitingSignal.reason);
            waitingSignal.addEventListener("abort", onAbort, { once: true });
            getRuntime()
                .then((runtime) => {
                    waitingSignal.removeEventListener("abort", onAbort);
                    waitingSignal.throwIfAborted();
                    if (closed) {
                        throw new Error(
                            "The instance network client is closed.",
                        );
                    }
                    // Acquire the runtime's operation lease in this resolution callback.
                    // An extra await here would allow another snapshot to retire it first.
                    resolve(operation(runtime));
                }, reject)
                .catch(reject)
                .finally(() => {
                    waitingSignal.removeEventListener("abort", onAbort);
                });
            if (waitingSignal.aborted) {
                onAbort();
            }
        });
    }

    return {
        /** The timeout remains attached until the streamed response body completes. */
        async fetch(
            input: string | URL | Request,
            init?: RequestInit,
        ): Promise<Response> {
            const signal =
                init?.signal ??
                (input instanceof Request ? input.signal : undefined);
            signal?.throwIfAborted();

            return loadAndRun((runtime) => runtime.fetch(input, init), signal);
        },

        /** Own the SDK's agent until completion; deadline/abort also destroys its sockets. */
        async withHttpsAgent<T>(
            operation: (options: ConfiguredHttpsOptions) => Promise<T>,
            signal?: AbortSignal,
        ): Promise<T> {
            signal?.throwIfAborted();

            return loadAndRun(
                (runtime) => runtime.withHttpsAgent(operation, signal),
                signal,
            );
        },

        /** Stop accepting work and drain existing operations before releasing DNS/pools. */
        async close(): Promise<void> {
            closed = true;
            await loading?.catch(() => undefined);
            if (current) {
                retire(current.runtime);
                current = undefined;
            }
            await Promise.all(retiring);
            if (cleanupFailure) {
                throw new Error(
                    "An instance network configuration failed to close.",
                    {
                        cause: cleanupFailure,
                    },
                );
            }
        },
    };
}
