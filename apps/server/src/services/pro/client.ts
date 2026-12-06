import {
    propertySearchResponseSchema,
    propertyValueResponseSchema,
} from "@repo/shared/wealth/property-valuations";
import { z } from "zod";

import {
    type ActivationRequest,
    activationSchema,
    authSchema,
    entitlementSchema,
    heartbeatRequestSchema,
    heartbeatResponseSchema,
    type InstanceAuth,
    type MarketQuery,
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

const remoteCodes = z.enum([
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
const errorSchema = z.strictObject({
    apiVersion: z.literal("1"),
    error: z.strictObject({
        code: remoteCodes,
        message: z.string().max(1000),
        retryable: z.boolean(),
    }),
    requestId: z.string().max(200),
});
const statusCodes: Record<number, readonly ProErrorCode[]> = {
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

/**
 * Resolve a hosted Retry-After header within the existing status-specific retry bounds.
 *
 * @param response - The hosted response whose error body and status have been validated.
 * @returns The delay in milliseconds, capped at one day.
 */
const retryDelayMs = (response: Response): number => {
    const minimum = response.status === 429 ? 60_000 : 30_000;
    const value = response.headers.get("retry-after");
    if (!value) return minimum;

    // Accept delay-seconds or an HTTP date. The legacy asctime form implies GMT.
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

    return Math.min(86_400_000, Math.max(minimum, delay));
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

/** Fixed-origin, bounded, uncached client. Injection changes transport, never credential destinations. */
export const createProClient = (
    options: { fetch?: typeof fetch; timeoutMs?: number } = {},
) => {
    const send = options.fetch ?? fetch;
    const timeoutMs = options.timeoutMs ?? 10_000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000)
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
                (!/^\d+$/.test(length) || Number(length) > 1024 * 1024)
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
                    if (size > 1024 * 1024)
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
            if (!statuses.includes(response.status)) {
                const error = errorSchema.safeParse(value);
                if (
                    !error.success ||
                    !statusCodes[response.status]?.includes(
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
            // Retain a trusted request reference so local logs can identify the hosted failure.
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

            // Only local exceptions are retained; the remote body and its message are never attached.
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
    const headers = (auth: InstanceAuth) => {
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
                `https://entitlements.usestash.net/v1/properties/search?${new URLSearchParams({ query: valid })}`,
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
                `https://entitlements.usestash.net/v1/properties/value?${new URLSearchParams({ addressId: valid })}`,
                propertyValueResponseSchema,
                { headers: headers(auth) },
                signal,
                [200],
                options.timeoutMs ?? 65000,
                "property_value",
            );
            if (
                quote.addressId !== valid ||
                Date.parse(quote.checkedAt) > Date.now() + 60000
            )
                throw new ProError("invalid_response");

            return quote;
        },
        reserveBackup: (
            auth: InstanceAuth,
            input: RemoteReserveRequest,
            signal?: AbortSignal,
        ) =>
            request(
                "https://entitlements.usestash.net/v1/backups/reserve",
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
        completeBackup: async (
            auth: InstanceAuth,
            id: string,
            signal?: AbortSignal,
        ) => {
            const result = await request(
                `https://entitlements.usestash.net/v1/backups/${parse(remoteId, id, "invalid_request")}/complete`,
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
        backupStatus: async (
            auth: InstanceAuth,
            id: string,
            signal?: AbortSignal,
        ) => {
            const result = await request(
                `https://entitlements.usestash.net/v1/backups/${parse(remoteId, id, "invalid_request")}`,
                remoteStatus,
                { headers: headers(auth) },
                signal,
            );
            if (result.backupId !== id) throw new ProError("invalid_response");

            return result;
        },
        currentBackup: (auth: InstanceAuth, signal?: AbortSignal) =>
            request(
                "https://entitlements.usestash.net/v1/backups/current",
                remoteCurrent,
                {
                    headers: {
                        ...headers(auth),
                        "X-Stash-Backup-Envelope": "2",
                    },
                },
                signal,
            ),
        downloadBackup: (auth: InstanceAuth, signal?: AbortSignal) =>
            request(
                "https://entitlements.usestash.net/v1/backups/current/download",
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
        activate: (input: ActivationRequest, signal?: AbortSignal) =>
            request(
                "https://activation.usestash.net/v1/activate",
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
        entitlement: (auth: InstanceAuth, signal?: AbortSignal) =>
            request(
                "https://entitlements.usestash.net/v1/entitlement",
                entitlementSchema,
                { headers: headers(auth) },
                signal,
            ),
        heartbeat: (
            auth: InstanceAuth,
            healthy: boolean,
            signal?: AbortSignal,
        ) =>
            request(
                "https://heartbeat.usestash.net/v1/heartbeat",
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
        async market(
            auth: InstanceAuth,
            query: MarketQuery,
            signal?: AbortSignal,
        ) {
            const valid = parse(marketQuerySchema, query, "invalid_request");
            const path =
                valid.kind === "fx"
                    ? `/v1/fx?from=${valid.from}&to=${valid.to}`
                    : `/v1/${valid.kind === "metal" ? "metals" : "crypto"}/${valid.symbol}`;
            const result = await request(
                `https://entitlements.usestash.net${path}`,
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

export type ProClient = ReturnType<typeof createProClient>;
