import { createHash } from "node:crypto";

import type { BackupRecord } from "../backups/contracts.js";
import { createProClient } from "./client.js";
import type {
    ActivationRequest,
    EntitlementResponse,
    FxResponse,
    InstanceAuth,
    MarketQuery,
    ProMetadata,
    QuoteResponse,
} from "./contracts.js";
import { metadataSchema, productKeySchema } from "./contracts.js";
import { withDeadline } from "./deadline.js";
import { cancelled, ProError, safeError } from "./errors.js";
import { createRemoteBackupTransport, type RemoteOptions } from "./remote.js";
import type { ArchiveDownloadDestination } from "./remote-streams.js";
import {
    type Credentials,
    createProStateStore,
    legacyProDigest,
    newCredentials,
    type ProIssue,
    type ProState,
} from "./state.js";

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
    /** Receives only safe issue codes, after the state is durable. Deduplicate by code. */
    reportIssue?: (issue: ProIssue, signal: AbortSignal) => Promise<void>;
}

function status(state: ProState | null): ProStatus {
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
}

/** Durable instance activation and last-confirmed entitlements; no database import. */
export function createProService(options: ProServiceOptions) {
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
    let paused = 0,
        writeEpoch = new AbortController();
    function run<T>(
        task: (signal: AbortSignal) => Promise<T>,
        signal?: AbortSignal,
        readOnly = false,
    ): Promise<T> {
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
        operations.add(operation);
        if (!readOnly) writers.add(operation);
        void operation
            .finally(() => {
                operations.delete(operation);
                writers.delete(operation);
            })
            .catch(() => {});

        return operation;
    }
    function auth(state: ProState, credentials: Credentials): InstanceAuth {
        return {
            credential: credentials.credential,
            fingerprint: state.identity.fingerprint,
            fingerprintVersion: 1,
        };
    }
    function readyToRetry(state: ProState) {
        if (state.retryAt > clock())
            throw new ProError("retry_deferred", state.retryAt - clock());
    }
    async function checked(
        state: ProState,
        credentials: Credentials,
        write: () => Promise<void>,
        request: () => Promise<EntitlementResponse>,
        signal: AbortSignal,
    ): Promise<ProStatus> {
        state.lastCheckedAt = new Date(clock()).toISOString();
        try {
            const confirmed = await request();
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
                          0.1,
                  )
                : 0;
            await write();
            const reportIssue = options.reportIssue;
            if (!state.issueReported && reportIssue) {
                const issue = { ...state.issue };
                // A notification outage must not overwrite the licensing evidence.
                try {
                    await withDeadline(
                        (reportSignal) => reportIssue(issue, reportSignal),
                        signal,
                    );
                    state.issueReported = true;
                    await write();
                } catch {
                    /* Retry the durable notification on the next check. */
                }
            }
            throw error;
        }
    }
    const service = {
        getStatus: () =>
            run(async () => status(await store.read()), undefined, true),
        /** Gate new mutations/transfers and drain prior state writers; reads remain available. */
        async pause(settings: { signal?: AbortSignal } = {}) {
            cancelled(settings.signal);
            paused++;
            writeEpoch.abort();
            let released = false;
            const release = () => {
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
                    45000,
                );

                return release;
            } catch (error) {
                release();
                throw error;
            }
        },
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
        getRemoteBackup: (signal?: AbortSignal) =>
            run(async (operationSignal) => {
                const state = await store.read();
                if (!state?.active) throw new ProError("not_activated");

                return remote.current(
                    auth(state, state.active),
                    operationSignal,
                );
            }, signal),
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
                        state.pending?.keyHash.length === 64 ||
                        state.active?.keyHash.length === 64
                            ? legacyProDigest(parsed.data)
                            : undefined;
                    const matchesKey = (record: Credentials) =>
                        record.keyHash === keyHash ||
                        record.keyHash === legacyHash;
                    if (
                        state.pending &&
                        !matchesKey(state.pending) &&
                        !settings.replacePending
                    )
                        throw new ProError("activation_pending");
                    readyToRetry(state);

                    // Upgrade the identifier while retaining the original retry credentials.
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
        refreshEntitlement: (signal?: AbortSignal) =>
            run(
                async (operationSignal) =>
                    store.locked(async (state, write, lockSignal) => {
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
                        );
                    }, operationSignal),
                signal,
            ),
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
        async fx(
            from: string,
            to: string,
            signal?: AbortSignal,
        ): Promise<FxResponse> {
            const result = await service.market(
                { kind: "fx", from, to },
                signal,
            );
            if (result.kind !== "fx") throw new ProError("invalid_response");

            return result;
        },
        async crypto(
            symbol: "BTC" | "ETH",
            signal?: AbortSignal,
        ): Promise<Extract<QuoteResponse, { kind: "crypto" }>> {
            const result = await service.market(
                { kind: "crypto", symbol },
                signal,
            );
            if (result.kind !== "crypto")
                throw new ProError("invalid_response");

            return result;
        },
        async metal(
            symbol: "XAU" | "XAG" | "XPT" | "XPD",
            signal?: AbortSignal,
        ): Promise<Extract<QuoteResponse, { kind: "metal" }>> {
            const result = await service.market(
                { kind: "metal", symbol },
                signal,
            );
            if (result.kind !== "metal") throw new ProError("invalid_response");

            return result;
        },
        async close() {
            shutdown.abort();
            await Promise.allSettled([...operations]);
        },
    };

    return service;
}
export type ProService = ReturnType<typeof createProService>;
