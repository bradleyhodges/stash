import {
    type PropertySearchResponse,
    type PropertyValueResponse,
    propertySearchResponseSchema,
    propertyValueResponseSchema,
} from "@repo/shared/wealth/property-valuations";
import { z } from "zod";
import {
    type ActivationRequest,
    activationSchema,
    authSchema,
    type EntitlementResponse,
    entitlementSchema,
    heartbeatRequestSchema,
    heartbeatResponseSchema,
    type InstanceAuth,
    type MarketQuery,
    type MarketResponse,
    marketQuerySchema,
    marketSchema,
} from "./contracts.js";
import { withDeadline } from "./deadline.js";
import {
    cancelled,
    ProError,
    type ProErrorCode,
    type PropertyFailureDiagnostics,
    type PropertyFailureOperation,
    propertyFailureReasons,
    propertyFailureStages,
} from "./errors.js";
import {
    downloadGrant,
    type RemoteReserveRequest,
    remoteCurrent,
    remoteId,
    remoteReservation,
    remoteReserveRequest,
    remoteStatus,
} from "./remote-contracts.js";

const ACTIVATION_ORIGIN = "https://activation.usestash.net";
const ENTITLEMENTS_ORIGIN = "https://entitlements.usestash.net";
const HEARTBEAT_ORIGIN = "https://heartbeat.usestash.net";
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 30_000;
const PROPERTY_VALUE_TIMEOUT_MS = 65_000;
const PROPERTY_VALUE_CLOCK_SKEW_MS = 60_000;
const DEFAULT_RETRY_MS = 30_000;
const RATE_LIMIT_RETRY_MS = 60_000;
const MAX_RETRY_MS = 86_400_000;
const MAX_JSON_BYTES = 1024 * 1024;

const REMOTE_ERROR_CODES = z.enum([
    "backup_conflict",
    "upload_expired",
    "upload_incomplete",
    "verification_failed",
    "invalid_request",
    "request_timeout",
    "invalid_credentials",
    "invalid_license",
    "license_revoked",
    "activation_conflict",
    "payload_too_large",
    "unsupported_media_type",
    "rate_limited",
    "not_found",
    "data_unavailable",
    "method_not_allowed",
    "service_unconfigured",
    "service_unavailable",
]);

const ERROR_SCHEMA = z.strictObject({
    apiVersion: z.literal("1"),
    error: z.strictObject({
        code: REMOTE_ERROR_CODES,
        message: z.string().max(1000),
        retryable: z.boolean(),
    }),
    requestId: z.string().max(200),
});

const ERROR_STATUS_CODES: Record<number, readonly ProErrorCode[]> = {
    400: ["invalid_request"],
    401: ["invalid_credentials"],
    403: ["invalid_license", "license_revoked"],
    404: ["not_found", "data_unavailable"],
    405: ["method_not_allowed"],
    408: ["request_timeout"],
    409: [
        "activation_conflict",
        "backup_conflict",
        "upload_expired",
        "upload_incomplete",
        "verification_failed",
    ],
    413: ["payload_too_large"],
    415: ["unsupported_media_type"],
    429: ["rate_limited"],
    503: ["service_unconfigured", "service_unavailable"],
};

export type ProClient = {
    /** Request a daily anonymous allowance without sending a transaction to the licence service. */
    merchantAllowance: (
        auth: InstanceAuth,
        signal: AbortSignal,
    ) => Promise<string>;
    /** Retrieve a leased manifest or one immutable catalogue artifact from the Pro origin. */
    merchantCatalogue: (
        auth: InstanceAuth,
        target: { etag: string | null } | { sha256: string },
        signal: AbortSignal,
    ) => Promise<Response>;
    /** Search for addresses using the authenticated property provider. */
    propertySearch: (
        auth: InstanceAuth,
        query: string,
        signal?: AbortSignal,
    ) => Promise<PropertySearchResponse>;

    /** Validate the property estimate against the supplied opaque address ID. */
    propertyValue: (
        auth: InstanceAuth,
        addressId: string,
        signal?: AbortSignal,
    ) => Promise<PropertyValueResponse>;

    /** Reserve the captured archive using the caller's durable request ID. */
    reserveBackup: (
        auth: InstanceAuth,
        input: RemoteReserveRequest,
        signal?: AbortSignal,
    ) => Promise<z.infer<typeof remoteReservation>>;

    /** Request verification of an uploaded object. The receipt may still be pending verification. */
    completeBackup: (
        auth: InstanceAuth,
        id: string,
        signal?: AbortSignal,
    ) => Promise<z.infer<typeof remoteStatus>>;

    backupStatus: (
        auth: InstanceAuth,
        id: string,
        signal?: AbortSignal,
    ) => Promise<z.infer<typeof remoteStatus>>;
    currentBackup: (
        auth: InstanceAuth,
        signal?: AbortSignal,
    ) => Promise<z.infer<typeof remoteCurrent>>;

    /** Obtain a short-lived Storage capability for the current archive. */
    downloadBackup: (
        auth: InstanceAuth,
        signal?: AbortSignal,
    ) => Promise<z.infer<typeof downloadGrant>>;

    activate: (
        input: ActivationRequest,
        signal?: AbortSignal,
    ) => Promise<EntitlementResponse>;
    entitlement: (
        auth: InstanceAuth,
        signal?: AbortSignal,
    ) => Promise<EntitlementResponse>;
    heartbeat: (
        auth: InstanceAuth,
        healthy: boolean,
        signal?: AbortSignal,
    ) => Promise<z.infer<typeof heartbeatResponseSchema>>;
    market(
        auth: InstanceAuth,
        query: MarketQuery,
        signal?: AbortSignal,
    ): Promise<MarketResponse>;
};

/**
 * Resolve a hosted Retry-After header within the existing status-specific retry bounds.
 *
 * @param response - The hosted response whose error body and status have been validated.
 * @returns The delay in milliseconds, capped at one day.
 */
const retryDelayMs = (response: Response): number => {
    const minimum =
        response.status === 429 ? RATE_LIMIT_RETRY_MS : DEFAULT_RETRY_MS;
    const value = response.headers.get("retry-after");
    if (!value) return minimum;

    // Treat the legacy asctime form as GMT when accepting the HTTP date
    let delay: number;
    if (/^\d+$/.test(value)) {
        delay = Number(value) * 1000;
    } else {
        const zonedDate =
            /^[A-Za-z]+, (?:\d{2} [A-Za-z]{3} \d{4}|\d{2}-[A-Za-z]{3}-\d{2}) \d{2}:\d{2}:\d{2} GMT$/;
        const asctimeDate =
            /^[A-Za-z]{3} [A-Za-z]{3} (?:\d{2}| \d) \d{2}:\d{2}:\d{2} \d{4}$/;
        if (!zonedDate.test(value) && !asctimeDate.test(value)) return minimum;

        const deadline = Date.parse(
            value.endsWith(" GMT") ? value : `${value} GMT`,
        );
        if (!Number.isFinite(deadline)) return minimum;

        delay = deadline - Date.now();
    }

    return Math.min(MAX_RETRY_MS, Math.max(minimum, delay));
};

/** Accept a complete, bounded failure classification only for the property operation actually requested. */
const propertyFailure = (
    response: Response | undefined,
    operation?: PropertyFailureOperation,
): PropertyFailureDiagnostics | undefined => {
    if (!response || response.ok || !operation) return undefined;
    if (response.headers.get("x-stash-failure-operation") !== operation)
        return undefined;

    const stage = z
        .enum(propertyFailureStages)
        .safeParse(response.headers.get("x-stash-failure-stage"));
    const reason = z
        .enum(propertyFailureReasons)
        .safeParse(response.headers.get("x-stash-failure-reason"));
    if (!stage.success || !reason.success) return undefined;

    const status = response.headers.get("x-stash-provider-status");

    return {
        providerOperation: operation,
        providerStage: stage.data,
        providerReason: reason.data,
        ...(status && /^[1-5][0-9]{2}$/.test(status)
            ? { providerStatus: Number(status) }
            : {}),
    };
};

/** Enforce trusted request and response contracts without retaining rejected payloads. */
const parse = <T>(
    schema: z.ZodType<T>,
    value: unknown,
    code: "invalid_request" | "invalid_response",
): T => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ProError(code);

    return parsed.data;
};

/**
 * Create a bounded, uncached client that sends credentials to fixed Pro origins.
 *
 * @param options - The optional transport and default request timeout in milliseconds.
 *
 * @returns A client that validates each request and response contract.
 *
 * @throws {ProError} If the configured timeout is outside the supported range.
 */
export const createProClient = (
    options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): ProClient => {
    const send = options.fetch ?? fetch;
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (
        !Number.isSafeInteger(timeoutMs) ||
        timeoutMs < 1 ||
        timeoutMs > MAX_TIMEOUT_MS
    )
        throw new ProError("invalid_request");

    /** Bound response bytes and cancellation, retaining only safe hosted evidence and actual local causes. */
    const transfer = async <T>(
        url: string,
        schema: z.ZodType<T>,
        init: RequestInit,
        signal?: AbortSignal,
        statuses: readonly number[] = [200],
        operationTimeoutMs = timeoutMs,
        propertyOperation?: PropertyFailureOperation,
    ): Promise<T> => {
        cancelled(signal);
        const controller = new AbortController();
        const timeout = setTimeout(
            () => controller.abort(),
            operationTimeoutMs,
        );
        const abort = () => controller.abort();
        signal?.addEventListener("abort", abort, { once: true });
        let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
        let response: Response | undefined;
        try {
            response = await send(url, {
                ...init,
                signal: controller.signal,
                redirect: "error",
                cache: "no-store",
            });

            // Require JSON and enforce the byte limit on both the declared length and incoming chunks
            if (
                response.headers
                    .get("content-type")
                    ?.split(";")[0]
                    ?.trim()
                    .toLowerCase() !== "application/json" ||
                !response.body
            )
                throw new ProError("invalid_response");
            const length = response.headers.get("content-length");
            if (
                length &&
                (!/^\d+$/.test(length) || Number(length) > MAX_JSON_BYTES)
            )
                throw new ProError("invalid_response");
            reader = response.body.getReader();
            const chunks: Uint8Array[] = [];
            let size = 0;
            const stop = () => {
                void reader?.cancel().catch(() => {});
            };
            controller.signal.addEventListener("abort", stop, { once: true });
            try {
                while (true) {
                    if (controller.signal.aborted)
                        throw new ProError("request_timeout");
                    const part = await reader.read();
                    if (controller.signal.aborted)
                        throw new ProError("request_timeout");
                    if (part.done) break;
                    size += part.value.byteLength;
                    if (size > MAX_JSON_BYTES)
                        throw new ProError("invalid_response");
                    chunks.push(part.value);
                }
            } finally {
                controller.signal.removeEventListener("abort", stop);
            }
            let value: unknown;
            try {
                value = JSON.parse(
                    new TextDecoder("utf-8", { fatal: true }).decode(
                        Buffer.concat(chunks),
                    ),
                );
            } catch {
                throw new ProError("invalid_response");
            }

            // Accept hosted error codes only when they match the endpoint's HTTP status
            if (!statuses.includes(response.status)) {
                const error = ERROR_SCHEMA.safeParse(value);
                if (
                    !error.success ||
                    !ERROR_STATUS_CODES[response.status]?.includes(
                        error.data.error.code,
                    )
                )
                    throw new ProError("service_unavailable");
                throw new ProError(
                    error.data.error.code,
                    retryDelayMs(response),
                );
            }

            return parse(schema, value, "invalid_response");
        } catch (error) {
            if (signal?.aborted) throw new ProError("cancelled");

            // Retain a trusted request reference so local logs can identify the hosted failure
            const failure = controller.signal.aborted
                ? new ProError("request_timeout")
                : error instanceof ProError
                  ? error
                  : new ProError("service_unavailable");
            const reference = response?.headers.get("x-request-id");
            const requestId =
                reference &&
                /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
                    reference,
                )
                    ? reference
                    : undefined;
            const property = propertyFailure(response, propertyOperation);
            const cause = error instanceof ProError ? error.cause : error;

            // Attach only local causes so upstream bodies and messages cannot reach operator diagnostics
            throw new ProError(
                failure.code,
                failure.retryAfterMs,
                {
                    stage: !response
                        ? "transport"
                        : failure.code === "invalid_response"
                          ? "validation"
                          : "response",
                    ...(response ? { status: response.status } : {}),
                    ...(requestId ? { requestId } : {}),
                    ...(property ? { property } : {}),
                },
                cause instanceof Error ? { cause } : undefined,
            );
        } finally {
            clearTimeout(timeout);
            signal?.removeEventListener("abort", abort);
            controller.abort();
            void reader?.cancel().catch(() => {});
            if (!reader) void response?.body?.cancel().catch(() => {});
        }
    };

    /** Enforce the deadline even when an injected transport does not honor abort signals. */
    const request = <T>(
        url: string,
        schema: z.ZodType<T>,
        init: RequestInit,
        signal?: AbortSignal,
        statuses: readonly number[] = [200],
        operationTimeoutMs = timeoutMs,
        propertyOperation?: PropertyFailureOperation,
    ): Promise<T> => {
        return withDeadline(
            (deadlineSignal) =>
                transfer(
                    url,
                    schema,
                    init,
                    deadlineSignal,
                    statuses,
                    operationTimeoutMs,
                    propertyOperation,
                ),
            signal,
            operationTimeoutMs,
        );
    };

    /** Validate the stored identity before sending credentials to the fixed hosted origin. */
    const headers = (auth: InstanceAuth): Record<string, string> => {
        const valid = parse(authSchema, auth, "invalid_request");

        return {
            authorization: `Bearer ${valid.credential}`,
            "x-stash-fingerprint": valid.fingerprint,
            "x-stash-fingerprint-version": "1",
            "cache-control": "no-store",
            accept: "application/json",
        };
    };

    return {
        /** Use the fixed entitlement origin so upload hosts never receive licence credentials. */
        merchantAllowance: async (auth, signal) => {
            const result = await request(
                `${ENTITLEMENTS_ORIGIN}/v1/merchant-allowance`,
                z.strictObject({ pass: z.string().regex(/^[a-f0-9]{128}$/) }),
                { headers: headers(auth) },
                signal,
            );

            return result.pass;
        },
        /** Streams catalogue data so the caller can verify the complete body against the release. */
        merchantCatalogue: (auth, target, signal) => {
            const requestHeaders = new Headers(headers(auth));
            let path = "/v1/merchant-catalogue/manifest";

            // Permit only a fixed operation or a validated digest under the same origin
            if ("sha256" in target) {
                if (!/^[a-f0-9]{64}$/.test(target.sha256))
                    throw new ProError("invalid_request");
                path = `/v1/merchant-catalogue/artifacts/${target.sha256}`;
            } else if (target.etag) {
                requestHeaders.set("if-none-match", target.etag);
            }

            return send(new URL(path, ENTITLEMENTS_ORIGIN), {
                headers: requestHeaders,
                signal: AbortSignal.any([
                    signal,
                    AbortSignal.timeout(MAX_TIMEOUT_MS),
                ]),
                redirect: "error",
                cache: "no-store",
            });
        },
        /** Autocomplete remains server-to-server; browser clients never receive the credential. */
        propertySearch: (
            auth: InstanceAuth,
            query: string,
            signal?: AbortSignal,
        ) => {
            const valid = parse(
                z
                    .string()
                    .trim()
                    .min(3)
                    .max(160)
                    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
                query,
                "invalid_request",
            );

            return request(
                `${ENTITLEMENTS_ORIGIN}/v1/properties/search?${new URLSearchParams({ query: valid })}`,
                propertySearchResponseSchema,
                { headers: headers(auth) },
                signal,
                [200],
                timeoutMs,
                "property_search",
            );
        },
        /** Browser rendering has its own bounded budget, independent of ordinary Pro requests. */
        propertyValue: async (
            auth: InstanceAuth,
            addressId: string,
            signal?: AbortSignal,
        ) => {
            const valid = parse(
                z.string().regex(/^[a-z0-9][a-z0-9._:/-]{0,255}$/i),
                addressId,
                "invalid_request",
            );
            const quote = await request(
                `${ENTITLEMENTS_ORIGIN}/v1/properties/value?${new URLSearchParams({ addressId: valid })}`,
                propertyValueResponseSchema,
                { headers: headers(auth) },
                signal,
                [200],
                options.timeoutMs ?? PROPERTY_VALUE_TIMEOUT_MS,
                "property_value",
            );

            // Accept only a quote for this address with an observation within the allowed clock skew
            if (
                quote.addressId !== valid ||
                Date.parse(quote.checkedAt) >
                    Date.now() + PROPERTY_VALUE_CLOCK_SKEW_MS
            )
                throw new ProError("invalid_response");

            return quote;
        },

        /** Reserve an archive under its durable request ID for idempotent retries. */
        reserveBackup: (
            auth: InstanceAuth,
            input: RemoteReserveRequest,
            signal?: AbortSignal,
        ) =>
            request(
                `${ENTITLEMENTS_ORIGIN}/v1/backups/reserve`,
                remoteReservation,
                {
                    method: "POST",
                    headers: {
                        ...headers(auth),
                        "content-type": "application/json",
                    },
                    body: JSON.stringify(
                        parse(remoteReserveRequest, input, "invalid_request"),
                    ),
                },
                signal,
            ),

        /** Ask Pro to verify the stored archive and require a receipt for the same ID. */
        completeBackup: async (
            auth: InstanceAuth,
            id: string,
            signal?: AbortSignal,
        ) => {
            const result = await request(
                `${ENTITLEMENTS_ORIGIN}/v1/backups/${parse(remoteId, id, "invalid_request")}/complete`,
                remoteStatus,
                {
                    method: "POST",
                    headers: {
                        ...headers(auth),
                        "content-type": "application/json",
                    },
                    body: JSON.stringify({ apiVersion: "1" }),
                },
                signal,
                [200, 202],
            );
            if (result.backupId !== id || result.status === "pending")
                throw new ProError("invalid_response");

            return result;
        },

        /** Observe the verification state of the authenticated reservation. */
        backupStatus: async (
            auth: InstanceAuth,
            id: string,
            signal?: AbortSignal,
        ) => {
            const result = await request(
                `${ENTITLEMENTS_ORIGIN}/v1/backups/${parse(remoteId, id, "invalid_request")}`,
                remoteStatus,
                { headers: headers(auth) },
                signal,
            );
            if (result.backupId !== id) throw new ProError("invalid_response");

            return result;
        },

        /** Request metadata using the envelope version that understands both checksum formats. */
        currentBackup: (auth: InstanceAuth, signal?: AbortSignal) =>
            request(
                `${ENTITLEMENTS_ORIGIN}/v1/backups/current`,
                remoteCurrent,
                {
                    headers: {
                        ...headers(auth),
                        "X-Stash-Backup-Envelope": "2",
                    },
                },
                signal,
            ),

        /** Request a fresh Storage grant without forwarding instance credentials to Storage. */
        downloadBackup: (auth: InstanceAuth, signal?: AbortSignal) =>
            request(
                `${ENTITLEMENTS_ORIGIN}/v1/backups/current/download`,
                downloadGrant,
                {
                    method: "POST",
                    headers: {
                        ...headers(auth),
                        "content-type": "application/json",
                    },
                    body: JSON.stringify({ apiVersion: "1" }),
                },
                signal,
            ),

        /** Send activation proof and the product key only to the activation origin. */
        activate: (input: ActivationRequest, signal?: AbortSignal) =>
            request(
                `${ACTIVATION_ORIGIN}/v1/activate`,
                entitlementSchema,
                {
                    method: "POST",
                    headers: {
                        "content-type": "application/json",
                        "cache-control": "no-store",
                        accept: "application/json",
                    },
                    body: JSON.stringify(
                        parse(activationSchema, input, "invalid_request"),
                    ),
                },
                signal,
            ),

        /** Reconfirm the licensed instance identity and its current features. */
        entitlement: (auth: InstanceAuth, signal?: AbortSignal) =>
            request(
                `${ENTITLEMENTS_ORIGIN}/v1/entitlement`,
                entitlementSchema,
                { headers: headers(auth) },
                signal,
            ),

        /** Report only the instance health bit and use the hosted receipt timestamp. */
        heartbeat: (
            auth: InstanceAuth,
            healthy: boolean,
            signal?: AbortSignal,
        ) =>
            request(
                `${HEARTBEAT_ORIGIN}/v1/heartbeat`,
                heartbeatResponseSchema,
                {
                    method: "POST",
                    headers: {
                        ...headers(auth),
                        "content-type": "application/json",
                    },
                    body: JSON.stringify(
                        parse(
                            heartbeatRequestSchema,
                            { apiVersion: "1", healthy },
                            "invalid_request",
                        ),
                    ),
                },
                signal,
            ),

        /** Verify that hosted market data matches the requested kind, currency symbol or date range. */
        market: async (
            auth: InstanceAuth,
            query: MarketQuery,
            signal?: AbortSignal,
        ): Promise<MarketResponse> => {
            const valid = parse(marketQuerySchema, query, "invalid_request");
            const path =
                valid.kind === "fx"
                    ? `/v1/fx?from=${valid.from}&to=${valid.to}`
                    : `/v1/${valid.kind === "metal" ? "metals" : "crypto"}/${valid.symbol}`;
            const result = await request(
                `${ENTITLEMENTS_ORIGIN}${path}`,
                marketSchema,
                { headers: headers(auth) },
                signal,
            );
            if (
                result.kind !== valid.kind ||
                (valid.kind === "fx"
                    ? result.kind !== "fx" ||
                      result.from !== valid.from ||
                      result.to !== valid.to
                    : result.kind === "fx" || result.symbol !== valid.symbol)
            )
                throw new ProError("invalid_response");

            return result;
        },
    };
};
