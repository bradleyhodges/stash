import { createHash } from "node:crypto";
import type { BackupRecord } from "../backups/contracts.js";
import { createProClient, type ProClient } from "./client.js";
import type {
    ActivationRequest,
    EntitlementResponse,
    FxResponse,
    InstanceAuth,
    MarketQuery,
    MarketResponse,
    ProMetadata,
    QuoteResponse,
} from "./contracts.js";
import { metadataSchema, productKeySchema } from "./contracts.js";
import { withDeadline } from "./deadline.js";
import { cancelled, ProError, safeError } from "./errors.js";
import { createRemoteBackupTransport, type RemoteOptions } from "./remote.js";
import type { RemoteBackup } from "./remote-contracts.js";
import type { ArchiveDownloadDestination } from "./remote-streams.js";
import {
    type Credentials,
    createProStateStore,
    legacyProDigest,
    newCredentials,
    type ProIssue,
    type ProState,
} from "./state.js";

const STATE_DRAIN_TIMEOUT_MS = 45_000;
const LEGACY_KEY_HASH_LENGTH = 64;
const RETRY_JITTER_FRACTION = 0.1;

export interface ProStatus {
    state: "unconfigured" | "pending" | "active" | "issue";
    instanceId: string | null;
    features: EntitlementResponse["entitlement"]["features"] | [];
    subscriptionStatus: "active" | "trialing" | null;
    lastConfirmedAt: string | null;
    lastCheckedAt: string | null;
    retryAt: string | null;
    issue: ProIssue | null;
}

export interface ProServiceOptions extends RemoteOptions {
    /** Absolute persistent application-state root, normally /data/application. */
    dataDirectory: string;
    /** Existing instance encryption key used to seal durable activation state. */
    encryptionKey: () => string;
    metadata: (signal: AbortSignal) => Promise<ProMetadata>;
    /** Core/service health only; never customer or financial details. */
    health?: (signal: AbortSignal) => Promise<boolean>;
    fetch?: typeof fetch;
    timeoutMs?: number;
    clock?: () => number;
    random?: () => number;
    /** Receives durable issue evidence. Deduplicate by code and the incident timestamp. */
    reportIssue?: (issue: ProIssue, signal: AbortSignal) => Promise<void>;
}

export type ProService = {
    /** Read the administrator status while maintenance is draining writers. */
    getStatus: () => Promise<ProStatus>;

    /** Pause writers and return an idempotent release function for the maintenance owner. */
    pause(settings?: { signal?: AbortSignal }): Promise<() => void>;

    /** Resolve only after the hosted service has verified the captured archive. */
    uploadBackup: (
        backup: BackupRecord,
        path: string,
        signal?: AbortSignal,
    ) => Promise<void>;

    getRemoteBackup: (signal?: AbortSignal) => Promise<RemoteBackup | null>;

    /** Stream the current archive or publish it to a new absolute file path after verification. */
    downloadRemote: (
        destination: ArchiveDownloadDestination,
        signal?: AbortSignal,
    ) => Promise<RemoteBackup>;

    /** Retry with saved proof. A different pending key requires explicit replacement. */
    activate: (
        productKey: string,
        signal?: AbortSignal,
        settings?: { replacePending?: boolean },
    ) => Promise<ProStatus>;

    /** Retry confirmation of a pending identity or refresh the confirmed identity. */
    refreshEntitlement: (
        signal?: AbortSignal,
        settings?: { manual?: boolean },
    ) => Promise<ProStatus>;

    propertySearch: (
        query: string,
        signal?: AbortSignal,
    ) => ReturnType<ProClient["propertySearch"]>;
    merchantAllowance: (signal: AbortSignal) => Promise<string | null>;
    merchantCatalogue: (
        target: { etag: string | null } | { sha256: string },
        signal: AbortSignal,
    ) => ReturnType<ProClient["merchantCatalogue"]>;
    propertyValue: (
        addressId: string,
        signal?: AbortSignal,
    ) => ReturnType<ProClient["propertyValue"]>;
    market: (
        query: MarketQuery,
        signal?: AbortSignal,
    ) => Promise<MarketResponse>;
    heartbeat: (signal?: AbortSignal) => ReturnType<ProClient["heartbeat"]>;

    fx(from: string, to: string, signal?: AbortSignal): Promise<FxResponse>;
    crypto(
        symbol: "BTC" | "ETH",
        signal?: AbortSignal,
    ): Promise<Extract<QuoteResponse, { kind: "crypto" }>>;
    metal(
        symbol: "XAU" | "XAG" | "XPT" | "XPD",
        signal?: AbortSignal,
    ): Promise<Extract<QuoteResponse, { kind: "metal" }>>;

    /** Permanently cancel the service and drain its operations. */
    close(): Promise<void>;
};

/** Project durable state into administrator status while keeping all credentials private. */
const status = (state: ProState | null): ProStatus => {
    const confirmed = state?.active?.confirmed;

    return {
        state: state?.issue
            ? "issue"
            : confirmed
              ? "active"
              : state?.pending
                ? "pending"
                : "unconfigured",
        instanceId: confirmed?.instanceId ?? null,
        features: confirmed ? [...confirmed.entitlement.features] : [],
        subscriptionStatus: confirmed?.entitlement.subscriptionStatus ?? null,
        lastConfirmedAt: confirmed?.entitlement.checkedAt ?? null,
        lastCheckedAt: state?.lastCheckedAt ?? null,
        retryAt: state?.retryAt ? new Date(state.retryAt).toISOString() : null,
        issue: state?.issue ? { ...state.issue } : null,
    };
};

/**
 * Manage instance activation, last-confirmed entitlements and licensed operations independently of database availability.
 *
 * @param options - The persistent storage root, instance key and cancellable runtime adapters.
 *
 * @returns A service whose operations share cancellation and maintenance barriers.
 *
 * @throws {ProError} If the persistent path or a configured request deadline is invalid.
 */
export const createProService = (options: ProServiceOptions): ProService => {
    const store = createProStateStore(
        options.dataDirectory,
        options.encryptionKey,
    );
    const client = createProClient(options);
    const remote = createRemoteBackupTransport(client, options);
    const clock = options.clock ?? Date.now;
    const random = options.random ?? Math.random;
    const shutdown = new AbortController();
    const operations = new Set<Promise<unknown>>();
    const writers = new Set<Promise<unknown>>();
    let paused = 0;
    let writeEpoch = new AbortController();

    /** Register an operation with shutdown and, for mutations, the current maintenance barrier. */
    const run = <T>(
        task: (signal: AbortSignal) => Promise<T>,
        signal?: AbortSignal,
        readOnly = false,
    ): Promise<T> => {
        if (!readOnly && paused) return Promise.reject(new ProError("busy"));
        const combined = AbortSignal.any([
            shutdown.signal,
            ...(!readOnly ? [writeEpoch.signal] : []),
            ...(signal ? [signal] : []),
        ]);
        const operation = Promise.resolve().then(() => {
            cancelled(combined);

            return task(combined);
        });

        // Track work until settlement so shutdown and maintenance can drain it
        operations.add(operation);
        if (!readOnly) writers.add(operation);
        void operation
            .finally(() => {
                operations.delete(operation);
                writers.delete(operation);
            })
            .catch(() => {});

        return operation;
    };

    /** Select the instance authentication fields without exposing activation retry proof. */
    const auth = (state: ProState, credentials: Credentials): InstanceAuth => ({
        credential: credentials.credential,
        fingerprint: state.identity.fingerprint,
        fingerprintVersion: 1,
    });

    /** Honor the stored retry deadline across activation, entitlement checks and process restarts. */
    const readyToRetry = (state: ProState): void => {
        if (state.retryAt > clock())
            throw new ProError("retry_deferred", state.retryAt - clock());
    };

    /** Persist successful confirmation or a safe issue without discarding the prior confirmed entitlement on failure. */
    const checked = async (
        state: ProState,
        credentials: Credentials,
        write: () => Promise<void>,
        request: () => Promise<EntitlementResponse>,
        signal: AbortSignal,
        returnIssue = false,
    ): Promise<ProStatus> => {
        state.lastCheckedAt = new Date(clock()).toISOString();
        try {
            const confirmed = await request();

            // Reject identity changes except when confirming replacement credentials
            if (
                state.active?.credential === credentials.credential &&
                state.active.confirmed.instanceId !== confirmed.instanceId
            )
                throw new ProError("invalid_response");

            state.active = { ...credentials, confirmed };
            if (state.pending?.credential === credentials.credential)
                state.pending = null;
            state.issue = null;
            state.issueReported = false;
            state.retryAt = 0;
            await write();

            return status(state);
        } catch (raw) {
            const error = safeError(raw);
            if (
                error.code === "cancelled" ||
                error.code === "storage_unavailable"
            )
                throw error;

            // Keep the original incident timestamp and persist its retry schedule before notifying administrators
            const changed = state.issue?.code !== error.code;
            state.issue = {
                code: error.code,
                retryable: error.retryable,
                since: changed
                    ? new Date(clock()).toISOString()
                    : (state.issue?.since ?? new Date(clock()).toISOString()),
            };
            if (changed) state.issueReported = false;
            state.retryAt = error.retryable
                ? clock() +
                  error.retryAfterMs +
                  Math.floor(
                      Math.max(0, Math.min(1, random())) *
                          error.retryAfterMs *
                          RETRY_JITTER_FRACTION,
                  )
                : 0;
            await write();
            const reportIssue = options.reportIssue;
            if (!state.issueReported && reportIssue) {
                const issue = { ...state.issue };
                try {
                    await withDeadline(
                        (reportSignal) => reportIssue(issue, reportSignal),
                        signal,
                    );
                    state.issueReported = true;
                    await write();
                } catch {
                    // Keep the stored issue unacknowledged so the next check can retry delivery
                }
            }

            // A manual check renders the recorded outcome while background callers need the failure
            if (returnIssue) return status(state);

            throw error;
        }
    };

    const service: ProService = {
        /** Read the durable administrator status even while state writers are paused. */
        getStatus: () =>
            run(async () => status(await store.read()), undefined, true),

        /** Gate new mutations and transfers, then cancel and drain existing state writers. */
        pause: async (
            settings: { signal?: AbortSignal } = {},
        ): Promise<() => void> => {
            cancelled(settings.signal);
            paused++;
            writeEpoch.abort();
            let released = false;

            /** Reopen the writer epoch only after the final maintenance pause is released. */
            const release = (): void => {
                if (released) return;
                released = true;
                paused--;
                if (!paused) writeEpoch = new AbortController();
            };
            try {
                await withDeadline(
                    async () => {
                        await Promise.allSettled([...writers]);
                    },
                    settings.signal,
                    STATE_DRAIN_TIMEOUT_MS,
                );

                return release;
            } catch (error) {
                release();
                throw error;
            }
        },

        /** Upload a captured archive under the current confirmed instance identity. */
        uploadBackup: (
            backup: BackupRecord,
            path: string,
            signal?: AbortSignal,
        ) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) throw new ProError("not_activated");
                await remote.upload(
                    backup,
                    path,
                    auth(state, state.active),
                    state.active.confirmed.instanceId,
                    operationSignal,
                );
            }, signal),

        /** Authorize a metadata read with the confirmed instance credential. */
        getRemoteBackup: (signal?: AbortSignal) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) throw new ProError("not_activated");

                return remote.current(
                    auth(state, state.active),
                    operationSignal,
                );
            }, signal),

        /** Authenticate a download and pass the archive to a file or streaming destination. */
        downloadRemote: (
            destination: ArchiveDownloadDestination,
            signal?: AbortSignal,
        ) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) throw new ProError("not_activated");

                return remote.download(
                    auth(state, state.active),
                    destination,
                    operationSignal,
                );
            }, signal),

        /** Persist retry credentials before activating or replacing a pending product key. */
        activate: (
            productKey: string,
            signal?: AbortSignal,
            settings: { replacePending?: boolean } = {},
        ) =>
            run(async (operationSignal) => {
                const parsed = productKeySchema.safeParse(productKey);
                if (!parsed.success) throw new ProError("invalid_request");

                return store.locked(async (state, write, lockSignal) => {
                    const keyHash = createHash("sha512")
                        .update(parsed.data)
                        .digest("hex");
                    const legacyHash =
                        state.pending?.keyHash.length ===
                            LEGACY_KEY_HASH_LENGTH ||
                        state.active?.keyHash.length === LEGACY_KEY_HASH_LENGTH
                            ? legacyProDigest(parsed.data)
                            : undefined;
                    const matchesKey = (record: Credentials): boolean =>
                        record.keyHash === keyHash ||
                        record.keyHash === legacyHash;
                    if (
                        state.pending &&
                        !matchesKey(state.pending) &&
                        !settings.replacePending
                    )
                        throw new ProError("activation_pending");
                    readyToRetry(state);

                    // Upgrade the key identifier while retaining the original retry credentials
                    const credentials =
                        state.pending && matchesKey(state.pending)
                            ? state.pending
                            : state.active && matchesKey(state.active)
                              ? state.active
                              : newCredentials(keyHash);
                    credentials.keyHash = keyHash;
                    state.pending =
                        credentials === state.active ? null : credentials;
                    await write();

                    return checked(
                        state,
                        credentials,
                        write,
                        async () => {
                            // Collect and validate activation metadata within the lock's cancellation scope
                            const metadata = metadataSchema.safeParse(
                                await withDeadline(
                                    options.metadata,
                                    lockSignal,
                                    options.timeoutMs,
                                ),
                            );
                            if (!metadata.success)
                                throw new ProError("invalid_request");
                            const request: ActivationRequest = {
                                ...auth(state, credentials),
                                activationProof: credentials.activationProof,
                                productKey: parsed.data,
                                metadata: metadata.data,
                            };

                            return client.activate(request, lockSignal);
                        },
                        lockSignal,
                    );
                }, operationSignal);
            }, signal),

        /** Check the saved identity immediately on request, subject to the hosted rate limit. */
        refreshEntitlement: (
            signal?: AbortSignal,
            { manual = false }: { manual?: boolean } = {},
        ) =>
            run(
                async (operationSignal) =>
                    store.locked(async (state, write, lockSignal) => {
                        // A manual check can retry a transient failure before the next scheduled attempt
                        if (!manual || state.issue?.code === "rate_limited")
                            readyToRetry(state);

                        const credentials = state.pending ?? state.active;
                        if (!credentials) throw new ProError("not_activated");

                        return checked(
                            state,
                            credentials,
                            write,
                            () =>
                                client.entitlement(
                                    auth(state, credentials),
                                    lockSignal,
                                ),
                            lockSignal,
                            manual,
                        );
                    }, operationSignal),
                signal,
            ),
        /** Keep expired and unactivated instances eligible for the anonymous free allowance. */
        merchantAllowance: (signal) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) return null;

                try {
                    return await client.merchantAllowance(
                        auth(state, state.active),
                        operationSignal,
                    );
                } catch (error) {
                    if (
                        error instanceof ProError &&
                        [
                            "invalid_credentials",
                            "invalid_license",
                            "license_revoked",
                            "not_found",
                        ].includes(error.code)
                    )
                        return null;
                    throw error;
                }
            }, signal),
        /** Checks the saved Pro identity without making credentials available to the catalogue store. */
        merchantCatalogue: (target, signal) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) return new Response(null, { status: 401 });

                return client.merchantCatalogue(
                    auth(state, state.active),
                    target,
                    operationSignal,
                );
            }, signal),
        /** Every property request is authorized afresh by the hosted service. */
        propertySearch: (query: string, signal?: AbortSignal) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) throw new ProError("not_activated");

                return client.propertySearch(
                    auth(state, state.active),
                    query,
                    operationSignal,
                );
            }, signal),
        /** Credentials and browser-rendering work remain outside the web process. */
        propertyValue: (addressId: string, signal?: AbortSignal) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) throw new ProError("not_activated");

                return client.propertyValue(
                    auth(state, state.active),
                    addressId,
                    operationSignal,
                );
            }, signal),

        /** Request validated market data under the confirmed instance identity. */
        market: (query: MarketQuery, signal?: AbortSignal) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) throw new ProError("not_activated");

                return client.market(
                    auth(state, state.active),
                    query,
                    operationSignal,
                );
            }, signal),

        /** Report bounded health evidence while keeping heartbeat retries separate from activation. */
        heartbeat: (signal?: AbortSignal) =>
            run(
                async (operationSignal) =>
                    store.locked(async (state, write, lockSignal) => {
                        if (!state.active) throw new ProError("not_activated");
                        if (!options.health)
                            throw new ProError("service_unconfigured");
                        if (state.heartbeatRetryAt > clock())
                            throw new ProError(
                                "retry_deferred",
                                state.heartbeatRetryAt - clock(),
                            );
                        try {
                            // Treat an unavailable local health probe as unhealthy unless the lock was cancelled
                            let healthy = false;
                            try {
                                healthy =
                                    (await withDeadline(
                                        options.health,
                                        lockSignal,
                                        options.timeoutMs,
                                    )) === true;
                            } catch {
                                cancelled(lockSignal);
                            }
                            const receipt = await client.heartbeat(
                                auth(state, state.active),
                                healthy,
                                lockSignal,
                            );
                            if (state.heartbeatRetryAt) {
                                state.heartbeatRetryAt = 0;
                                await write();
                            }

                            return receipt;
                        } catch (raw) {
                            const error = safeError(raw);
                            if (error.retryable) {
                                state.heartbeatRetryAt =
                                    clock() + error.retryAfterMs;
                                await write();
                            }
                            throw error;
                        }
                    }, operationSignal),
                signal,
            ),

        /** Read USD exchange rates for an inclusive validated date range. */
        fx: async (
            from: string,
            to: string,
            signal?: AbortSignal,
        ): Promise<FxResponse> => {
            const result = await service.market(
                { kind: "fx", from, to },
                signal,
            );
            if (result.kind !== "fx") throw new ProError("invalid_response");

            return result;
        },

        /** Read a USD quote per coin for a supported cryptocurrency. */
        crypto: async (
            symbol: "BTC" | "ETH",
            signal?: AbortSignal,
        ): Promise<Extract<QuoteResponse, { kind: "crypto" }>> => {
            const result = await service.market(
                { kind: "crypto", symbol },
                signal,
            );
            if (result.kind !== "crypto")
                throw new ProError("invalid_response");

            return result;
        },

        /** Read a USD quote per troy ounce for a supported precious metal. */
        metal: async (
            symbol: "XAU" | "XAG" | "XPT" | "XPD",
            signal?: AbortSignal,
        ): Promise<Extract<QuoteResponse, { kind: "metal" }>> => {
            const result = await service.market(
                { kind: "metal", symbol },
                signal,
            );
            if (result.kind !== "metal") throw new ProError("invalid_response");

            return result;
        },

        /** Cancel remaining operations and wait until they have released their local resources. */
        close: async (): Promise<void> => {
            shutdown.abort();
            await Promise.allSettled([...operations]);
        },
    };

    return service;
};
