import {
    type BaseTransportOptions,
    createTransport,
    type Envelope,
    type ErrorEvent,
    type EventHint,
    type Metric,
    metrics,
    type Options,
    type StreamedSpanJSON,
    type Transport,
} from "@sentry/core";
import { anonymousProfile, applicationIssue, ISSUE_MESSAGE } from "./issues";

export interface Preferences {
    issues: boolean;
    telemetry: boolean;
}

export interface Destination {
    dsn: string;
    release: string;
    environment: "development" | "production";
}

export type Diagnostics = Destination & Preferences;

type ReadPreferences = (signal: AbortSignal) => Promise<Preferences | null>;

type Delivery = (url: string, init: RequestInit) => Promise<Response>;

export const DISABLED: Preferences = { issues: false, telemetry: false };

const OPERATION =
    /^(?:pageload|navigation|http\.(?:server|client)|db(?:\.sql\.query)?|ui\.render|function|resource\.(?:script|css)|job\.run|request\.handler|nextjs\.request)$/;
const METRIC = "stash.operation.duration";
const PERFORMANCE_FIELDS = new Set([
    "sentry.op",
    "sentry.environment",
    "sentry.release",
    "sentry.profiler_id",
    "app.runtime",
]);

export type CommonSentryOptions = Destination &
    Required<
        Pick<
            Options,
            | "beforeSendMetric"
            | "beforeSendSpan"
            | "dataCollection"
            | "maxBreadcrumbs"
            | "sendClientReports"
            | "tracePropagationTargets"
            | "transport"
        >
    > & {
        profileLifecycle: "trace";
        profileSessionSampleRate: number;
        enableLogs: false;
        sendDefaultPii: false;
        beforeSend: (event: ErrorEvent, hint: EventHint) => ErrorEvent | null;
        tracesSampler: (context: { name: string }) => number;
    };

/** Configure only exception reports and sampled performance data for this process or page. */
export const getCommonSentryOptions = (
    destination: Destination,
    runtime: "browser" | "web" | "core",
    current: () => Preferences,
    read: ReadPreferences,
    deliver: Delivery,
): CommonSentryOptions => ({
    ...destination,
    profileLifecycle: "trace",
    profileSessionSampleRate:
        destination.environment === "development" ? 1 : 0.1,
    enableLogs: false,
    sendDefaultPii: false,
    sendClientReports: false,
    tracePropagationTargets: [],
    maxBreadcrumbs: 0,
    dataCollection: {
        userInfo: false,
        httpHeaders: false,
        cookies: false,
        httpBodies: [],
        urlQueryParams: false,
        databaseQueryData: false,
        stackFrameVariables: false,
        frameContextLines: 0,
        queues: false,
        genAI: { inputs: false, outputs: false },
    },
    transport: (options: BaseTransportOptions): Transport =>
        reportingTransport(options, read, deliver),
    beforeSend: (event: ErrorEvent, hint: EventHint): ErrorEvent | null =>
        current().issues ? applicationIssue(event, hint, runtime) : null,

    // Never inherit a caller's decision to sample, or trace our own policy checks
    tracesSampler: ({ name }: { name: string }): number => {
        if (
            !current().telemetry ||
            /\/(?:_core\/(?:diagnostics|health|startup|maintenance)|health\b|_next\/static)|ingest\.us\.sentry\.io/.test(
                name,
            )
        )
            return 0;

        return destination.environment === "development" ? 1 : 0.05;
    },
    beforeSendSpan: (span: StreamedSpanJSON): StreamedSpanJSON => {
        // Use a bounded operation name in place of URLs, SQL statements and component text
        const op = span.attributes["sentry.op"];
        const name =
            typeof op === "string" && OPERATION.test(op) ? op : "application";
        const profiler = span.attributes["sentry.profiler_id"];

        // Record one duration per sampled root so metric volume follows trace sampling
        if (current().telemetry && span.is_segment && span.end_timestamp)
            metrics.distribution(
                METRIC,
                (span.end_timestamp - span.start_timestamp) * 1000,
                { unit: "millisecond" },
            );

        return {
            trace_id: span.trace_id,
            span_id: span.span_id,
            parent_span_id: span.parent_span_id,
            start_timestamp: span.start_timestamp,
            end_timestamp: span.end_timestamp,
            status: span.status,
            is_segment: span.is_segment,
            name,
            attributes: {
                "sentry.op": name,
                "sentry.environment": destination.environment,
                "sentry.release": destination.release,
                "app.runtime": runtime,
                ...(typeof profiler === "string" &&
                    /^[a-f0-9]{32}$/.test(profiler) && {
                        "sentry.profiler_id": profiler,
                    }),
            },
        };
    },
    beforeSendMetric: (metric: Metric): Metric | null =>
        current().telemetry && metric.name === METRIC
            ? {
                  name: METRIC,
                  type: "distribution",
                  unit: "millisecond",
                  value: metric.value,
                  attributes: {
                      "sentry.environment": destination.environment,
                      "sentry.release": destination.release,
                      "app.runtime": runtime,
                  },
              }
            : null,
});

/**
 * Deny both channels if a permission read fails or outlasts its deadline.
 *
 * @param read - Reads the effective settings with cancellation where supported.
 * @param signal - The delivery deadline, or a shorter limit for standalone policy reads.
 *
 * @returns The current permissions or a disabled policy while settings are unavailable.
 */
export const readPreferences = (
    read: ReadPreferences,
    signal: AbortSignal = AbortSignal.timeout(3000),
): Promise<Preferences> =>
    new Promise((resolve) => {
        // Release the caller even when a database driver is still processing cancellation
        const decline = (): void => resolve(DISABLED);
        if (signal.aborted) return decline();

        signal.addEventListener("abort", decline, { once: true });
        read(signal)
            .then((permissions) => resolve(permissions ?? DISABLED), decline)
            .finally(() => signal.removeEventListener("abort", decline));
    });

/** Recheck permissions inside the SDK queue, including for buffered spans and profile chunks. */
const reportingTransport = (
    options: BaseTransportOptions,
    read: ReadPreferences,
    deliver: Delivery,
): Transport => {
    // Keep the SDK's rate limiting and bounded flush behaviour for each independent channel
    const channel = (key: keyof Preferences): Transport =>
        createTransport({ ...options, bufferSize: 8 }, async ({ body }) => {
            // One deadline covers both the fresh permission check and the outbound request
            const signal = AbortSignal.timeout(10_000);
            const preferences = await readPreferences(read, signal);
            if (signal.aborted || !preferences[key]) return {};

            const response = await deliver(options.url, {
                method: "POST",
                body: typeof body === "string" ? body : new Uint8Array(body),
                credentials: "omit",
                referrerPolicy: "no-referrer",
                redirect: "error",
                cache: "no-store",
                signal,
            });
            await response.body?.cancel();

            return {
                statusCode: response.status,
                headers: {
                    "x-sentry-rate-limits": response.headers.get(
                        "x-sentry-rate-limits",
                    ),
                    "retry-after": response.headers.get("retry-after"),
                },
            };
        });

    const issues = channel("issues");
    const telemetry = channel("telemetry");

    return {
        send: async (envelope: Envelope) => {
            // Reject mixed envelopes, attachments, sessions and any future SDK data types
            const [headers, items] = envelope;
            const item = items[0];
            if (!item || items.length !== 1) return {};

            // Dynamic sampling headers may contain unsanitised transaction names
            delete headers.trace;
            const [header, payload] = item;
            if (typeof payload !== "object") return {};

            // An internal SDK failure can bypass beforeSend. Admit only our own projected errors
            if (
                header.type === "event" &&
                "exception" in payload &&
                payload.exception?.values?.[0]?.value === ISSUE_MESSAGE
            )
                return issues.send(envelope);

            // The SDK can append scope attributes and segment names after the public hooks
            if (
                (header.type === "span" || header.type === "trace_metric") &&
                "items" in payload
            ) {
                for (const item of payload.items) {
                    if (
                        !("name" in item) ||
                        (item.name !== METRIC &&
                            item.name !== "application" &&
                            !OPERATION.test(item.name))
                    )
                        return {};
                    if (!item.attributes) continue;

                    for (const field of Object.keys(item.attributes))
                        if (!PERFORMANCE_FIELDS.has(field))
                            delete item.attributes[field];
                }

                return telemetry.send(envelope);
            }

            if (header.type === "profile_chunk" && "profiler_id" in payload)
                return telemetry.send([
                    headers,
                    [[header, anonymousProfile(payload)]],
                ]);

            return {};
        },
        flush: async (timeout) =>
            (
                await Promise.all([
                    issues.flush(timeout),
                    telemetry.flush(timeout),
                ])
            ).every(Boolean),
    };
};
