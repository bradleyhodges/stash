import { API_VERSION, endpoints } from "./endpoints.ts";
import {
    RedbarkApiError,
    RedbarkClientError,
    type ResponseMetadata,
} from "./errors.ts";
import {
    abortable,
    delay,
    headerValue,
    integer,
    isRecord,
    metadata,
    readJson,
} from "./http.ts";
import type { Input, OperationId, Output, RedbarkErrorBody } from "./types.ts";

export interface RedbarkOptions {
    apiKey: string;
    /** Defaults to the checked-in contract release. */
    apiVersion?: string;
    /** HTTPS only. Use a trusted endpoint; it receives your API key. */
    baseUrl?: string;
    /** Total deadline per request, including retries and body consumption. Default 30s. */
    timeoutMs?: number;
    /** Additional attempts, capped at 5. Default 2. */
    maxRetries?: number;
    /** Default 500ms, with exponential full jitter. */
    retryDelayMs?: number;
    /** Maximum retry wait. Larger Retry-After values surface the API error. Default 30s. */
    maxRetryDelayMs?: number;
    /** Decoded response cap. Default 16 MiB. */
    maxResponseBytes?: number;
    /** Inject standards-compatible fetch for testing or tracing. */
    fetch?: typeof globalThis.fetch;
}

export interface RequestOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
    /** Enables safe POST/DELETE retries. Reuse for the same business action. */
    idempotencyKey?: string;
    /** Requests fresh provider data where supported, e.g. account balances. */
    noStore?: boolean;
}

export type RequestArgs<K extends OperationId> =
    Record<string, never> extends Input<K>
        ? [input?: Input<K>, options?: RequestOptions]
        : [input: Input<K>, options?: RequestOptions];
export interface RedbarkResponse<T> {
    data: T;
    metadata: ResponseMetadata;
}
export type ListOperation = {
    [K in OperationId]: Output<K> extends { object: "list"; data: unknown[] }
        ? (typeof endpoints)[K]["method"] extends "GET"
            ? K
            : never
        : never;
}[OperationId];
export type ListItem<K extends ListOperation> =
    Output<K> extends { data: (infer T)[] } ? T : never;
export interface PaginationOptions extends RequestOptions {
    /** Hard safety bound. Default 10,000 pages. */ maxPages?: number;
}
export type PaginationArgs<K extends ListOperation> =
    Record<string, never> extends Input<K>
        ? [input?: Input<K>, options?: PaginationOptions]
        : [input: Input<K>, options?: PaginationOptions];

interface WireInput {
    path?: Record<string, unknown>;
    query?: Record<string, unknown>;
    body?: unknown;
}

/** Shared transport for generated methods. No ambient credentials or global mutable state. */
export class RedbarkTransport {
    readonly #apiKey: string;
    readonly #version: string;
    readonly #baseUrl: URL;
    readonly #fetch: typeof globalThis.fetch;
    readonly #timeout: number;
    readonly #retries: number;
    readonly #retryDelay: number;
    readonly #maxRetryDelay: number;
    readonly #maxResponseBytes: number;

    constructor(options: RedbarkOptions) {
        this.#apiKey = headerValue(options.apiKey, "apiKey");
        this.#version = headerValue(
            options.apiVersion ?? API_VERSION,
            "apiVersion",
            255,
        );
        try {
            this.#baseUrl = new URL(
                options.baseUrl ?? "https://api.redbark.com/v2",
            );
        } catch {
            throw new RedbarkClientError(
                "configuration",
                "baseUrl must be an absolute HTTPS URL.",
            );
        }
        if (
            this.#baseUrl.protocol !== "https:" ||
            this.#baseUrl.username ||
            this.#baseUrl.password ||
            this.#baseUrl.search ||
            this.#baseUrl.hash
        ) {
            throw new RedbarkClientError(
                "configuration",
                "baseUrl must use HTTPS with no credentials, query, or fragment.",
            );
        }
        this.#baseUrl.pathname = this.#baseUrl.pathname.replace(/\/+$/, "");
        this.#fetch = options.fetch ?? globalThis.fetch;
        if (typeof this.#fetch !== "function")
            throw new RedbarkClientError(
                "configuration",
                "A fetch implementation is required.",
            );
        this.#timeout = integer(
            options.timeoutMs ?? 30_000,
            "timeoutMs",
            1,
            2_147_483_647,
        );
        this.#retries = integer(options.maxRetries ?? 2, "maxRetries", 0, 5);
        this.#retryDelay = integer(
            options.retryDelayMs ?? 500,
            "retryDelayMs",
            0,
            60_000,
        );
        this.#maxRetryDelay = integer(
            options.maxRetryDelayMs ?? 30_000,
            "maxRetryDelayMs",
            0,
            2_147_483_647,
        );
        this.#maxResponseBytes = integer(
            options.maxResponseBytes ?? 16 * 1024 * 1024,
            "maxResponseBytes",
            1,
            1024 * 1024 * 1024,
        );
    }

    /** Invoke any documented operation with its exact request and response types. */
    async request<K extends OperationId>(
        operation: K,
        ...args: RequestArgs<K>
    ): Promise<Output<K>> {
        return (await this.requestWithResponse(operation, ...args)).data;
    }

    /** Includes request ID, rate limits, and replay metadata. */
    requestWithResponse<K extends OperationId>(
        operation: K,
        ...[input, options]: RequestArgs<K>
    ): Promise<RedbarkResponse<Output<K>>> {
        const wire = (input ?? {}) as WireInput;

        return this.#send(
            operation,
            this.#url(operation, wire),
            wire.body,
            options ?? {},
        );
    }

    #url(operation: OperationId, input: WireInput): URL {
        if (!Object.hasOwn(endpoints, operation))
            throw new RedbarkClientError(
                "validation",
                "Unknown Redbark operation.",
            );
        const endpoint = endpoints[operation];
        if (!endpoint)
            throw new RedbarkClientError(
                "validation",
                "Unknown Redbark operation.",
            );
        let path: string = endpoint.path;
        const query = new URLSearchParams();
        for (const parameter of endpoint.parameters) {
            const value = input[parameter.location]?.[parameter.name];
            if (value === undefined) {
                if (parameter.required)
                    throw new RedbarkClientError(
                        "validation",
                        `Missing ${parameter.location} parameter: ${parameter.name}.`,
                    );
                continue;
            }
            validateParameter(
                value,
                parameter.schema,
                parameter.name,
                parameter.location,
            );
            if (parameter.location === "path") {
                if (
                    typeof value !== "string" ||
                    !value ||
                    value === "." ||
                    value === ".."
                )
                    throw new RedbarkClientError(
                        "validation",
                        `Invalid path parameter: ${parameter.name}.`,
                    );
                try {
                    path = path.replace(
                        `{${parameter.name}}`,
                        encodeURIComponent(value),
                    );
                } catch {
                    throw new RedbarkClientError(
                        "validation",
                        `Invalid path parameter: ${parameter.name}.`,
                    );
                }
            } else {
                for (const item of Array.isArray(value) ? value : [value]) {
                    const name =
                        Array.isArray(value) && !parameter.name.endsWith("[]")
                            ? `${parameter.name}[]`
                            : parameter.name;
                    query.append(name, String(item));
                }
            }
        }
        for (const location of ["path", "query"] as const) {
            for (const name of Object.keys(input[location] ?? {})) {
                if (
                    !endpoint.parameters.some(
                        (p) => p.location === location && p.name === name,
                    )
                )
                    throw new RedbarkClientError(
                        "validation",
                        `Unknown ${location} parameter: ${name}.`,
                    );
            }
        }
        if (endpoint.bodyRequired && input.body === undefined)
            throw new RedbarkClientError(
                "validation",
                "A request body is required.",
            );
        const url = new URL(`${this.#baseUrl.href.replace(/\/$/, "")}${path}`);
        url.search = query.toString();

        return url;
    }

    async #send<K extends OperationId>(
        operation: K,
        url: URL,
        body: unknown,
        options: RequestOptions,
    ): Promise<RedbarkResponse<Output<K>>> {
        const { method } = endpoints[operation];
        const timeout = integer(
            options.timeoutMs ?? this.#timeout,
            "timeoutMs",
            1,
            2_147_483_647,
        );
        const headers = new Headers({
            Authorization: `Bearer ${this.#apiKey}`,
            "Redbark-Version": this.#version,
            Accept: "application/json",
        });
        if (options.idempotencyKey !== undefined) {
            if (method !== "POST" && method !== "DELETE")
                throw new RedbarkClientError(
                    "validation",
                    "Idempotency keys are supported only for POST and DELETE; use the POST update alias.",
                );
            headers.set(
                "Idempotency-Key",
                headerValue(options.idempotencyKey, "idempotencyKey", 255),
            );
        }
        if (options.noStore) headers.set("Cache-Control", "no-store");
        let serialized: string | undefined;
        if (body !== undefined) {
            if (method === "GET")
                throw new RedbarkClientError(
                    "validation",
                    "GET requests cannot have a body.",
                );
            try {
                serialized = JSON.stringify(body);
            } catch (error) {
                throw new RedbarkClientError(
                    "validation",
                    "Request body must be JSON serializable.",
                    { cause: error },
                );
            }
            if (serialized === undefined)
                throw new RedbarkClientError(
                    "validation",
                    "Request body must be JSON serializable.",
                );
        }
        if (serialized !== undefined || method === "POST" || method === "PATCH")
            headers.set("Content-Type", "application/json");
        const controller = new AbortController();
        const cancel = () =>
            controller.abort(
                new RedbarkClientError(
                    "aborted",
                    "Redbark request was cancelled.",
                ),
            );
        options.signal?.addEventListener("abort", cancel, { once: true });
        if (options.signal?.aborted) cancel();
        const timer = setTimeout(
            () =>
                controller.abort(
                    new RedbarkClientError(
                        "timeout",
                        "Redbark request exceeded its deadline.",
                    ),
                ),
            timeout,
        );
        const safeToRetry =
            method === "GET" ||
            ((method === "POST" || method === "DELETE") &&
                options.idempotencyKey !== undefined);
        try {
            for (let attempt = 0; ; attempt++) {
                controller.signal.throwIfAborted();
                let response: Response;
                try {
                    response = await abortable(
                        this.#fetch(url.href, {
                            method,
                            headers,
                            body: serialized,
                            cache: "no-store",
                            redirect: "error",
                            signal: controller.signal,
                        }),
                        controller.signal,
                    );
                } catch (error) {
                    controller.signal.throwIfAborted();
                    if (!safeToRetry || attempt >= this.#retries)
                        throw new RedbarkClientError(
                            "network",
                            "Redbark request failed before a response was received.",
                            { cause: error },
                        );
                    await delay(this.#backoff(attempt), controller.signal);
                    continue;
                }
                const info = metadata(response);
                let payload: unknown;
                let responseFailure: unknown;
                try {
                    payload = await readJson(
                        response,
                        this.#maxResponseBytes,
                        controller.signal,
                    );
                } catch (error) {
                    controller.signal.throwIfAborted();
                    if (response.ok) {
                        if (error instanceof RedbarkClientError) throw error;
                        throw new RedbarkClientError(
                            "network",
                            "Redbark response could not be read.",
                            { cause: error },
                        );
                    }
                    payload = null;
                    responseFailure = error;
                }
                if (response.ok) {
                    if (!isRecord(payload))
                        throw new RedbarkClientError(
                            "invalid_response",
                            "Redbark returned a non-object response.",
                        );

                    return { data: payload as Output<K>, metadata: info };
                }
                const apiError = new RedbarkApiError(
                    info,
                    parseError(payload),
                    responseFailure === undefined
                        ? undefined
                        : { cause: responseFailure },
                );
                const retryable =
                    [429, 500, 502, 503, 504].includes(response.status) ||
                    (response.status === 409 &&
                        apiError.error?.code === "idempotency_key_in_use");
                const wait = Math.max(
                    this.#backoff(attempt),
                    info.retryAfterMs ?? 0,
                );
                if (
                    !safeToRetry ||
                    !retryable ||
                    attempt >= this.#retries ||
                    wait > this.#maxRetryDelay
                )
                    throw apiError;
                await delay(wait, controller.signal);
            }
        } finally {
            clearTimeout(timer);
            options.signal?.removeEventListener("abort", cancel);
        }
    }

    #backoff(attempt: number): number {
        return Math.floor(
            Math.random() *
                Math.min(this.#maxRetryDelay, this.#retryDelay * 2 ** attempt),
        );
    }

    /** Lazy sequential pages. Follows server links exactly and never prefetches. */
    async *pages<K extends ListOperation>(
        operation: K,
        ...[input, options = {}]: PaginationArgs<K>
    ): AsyncGenerator<Output<K>, void, undefined> {
        if (!Object.hasOwn(endpoints, operation) || !endpoints[operation].list)
            throw new RedbarkClientError(
                "pagination",
                "Only GET list operations support pagination.",
            );
        const maxPages = integer(
            options.maxPages ?? 10_000,
            "maxPages",
            1,
            1_000_000,
        );
        let url = this.#url(operation, input ?? {});
        const first = new URL(url);
        const visited = new Set<string>();
        for (let count = 0; ; count++) {
            if (count >= maxPages)
                throw new RedbarkClientError(
                    "pagination",
                    "Pagination exceeded maxPages.",
                );
            if (visited.has(url.href))
                throw new RedbarkClientError(
                    "pagination",
                    "Redbark returned a repeated pagination URL.",
                );
            visited.add(url.href);
            const { data } = await this.#send(
                operation,
                url,
                undefined,
                options,
            );
            const page: unknown = data;
            if (
                !isRecord(page) ||
                page.object !== "list" ||
                !Array.isArray(page.data) ||
                !(
                    page.next_page_url === null ||
                    typeof page.next_page_url === "string"
                )
            )
                throw new RedbarkClientError(
                    "invalid_response",
                    "Redbark returned an invalid list envelope.",
                );
            yield data;
            if (page.next_page_url === null) return;
            try {
                url = new URL(page.next_page_url, first);
            } catch {
                throw new RedbarkClientError(
                    "pagination",
                    "Redbark returned an invalid pagination URL.",
                );
            }
            if (
                url.origin !== first.origin ||
                url.pathname !== first.pathname ||
                url.username ||
                url.password ||
                url.hash
            )
                throw new RedbarkClientError(
                    "pagination",
                    "Pagination URL must target the same origin and resource.",
                );
        }
    }

    /** Lazy individual resources; breaking the loop stops further requests. */
    async *iterate<K extends ListOperation>(
        operation: K,
        ...args: PaginationArgs<K>
    ): AsyncGenerator<ListItem<K>, void, undefined> {
        for await (const page of this.pages(operation, ...args)) {
            for (const item of page.data) {
                if (args[1]?.signal?.aborted)
                    throw new RedbarkClientError(
                        "aborted",
                        "Redbark iteration was cancelled.",
                    );
                yield item as ListItem<K>;
            }
        }
    }
}

function parseError(payload: unknown): RedbarkErrorBody["error"] | null {
    if (!isRecord(payload) || !isRecord(payload.error)) return null;
    const value = payload.error;
    if (
        typeof value.type !== "string" ||
        ![
            "invalid_request_error",
            "authentication_error",
            "permission_error",
            "rate_limit_error",
            "idempotency_error",
            "upstream_error",
            "api_error",
        ].includes(value.type) ||
        typeof value.code !== "string" ||
        typeof value.message !== "string" ||
        !(value.param === null || typeof value.param === "string") ||
        typeof value.doc_url !== "string" ||
        typeof value.request_id !== "string"
    )
        return null;

    return value as unknown as RedbarkErrorBody["error"];
}

interface ParameterSchema {
    anyOf?: readonly ParameterSchema[];
    enum?: readonly unknown[];
    type?: string;
    items?: ParameterSchema;
    minimum?: number;
    maximum?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
}

/** Check the constraints emitted by the OpenAPI generator before encoding a value. */
const matchesParameter = (value: unknown, schema: ParameterSchema): boolean => {
    if (
        schema.anyOf &&
        !schema.anyOf.some((option) => matchesParameter(value, option))
    )
        return false;
    if (schema.enum && !schema.enum.includes(value)) return false;
    if (schema.type === "string") {
        if (typeof value !== "string") return false;
        // OpenAPI counts Unicode code points. Reject clearly oversized strings before allocating.
        if (
            schema.maxLength !== undefined &&
            value.length > schema.maxLength * 2
        )
            return false;
        if (schema.minLength !== undefined || schema.maxLength !== undefined) {
            const length = [...value].length;
            if (
                length < (schema.minLength ?? 0) ||
                length > (schema.maxLength ?? Infinity)
            )
                return false;
        }
        return (
            schema.pattern === undefined ||
            new RegExp(schema.pattern, "u").test(value)
        );
    }
    if (schema.type === "integer")
        return (
            typeof value === "number" &&
            Number.isSafeInteger(value) &&
            value >= (schema.minimum ?? -Infinity) &&
            value <= (schema.maximum ?? Infinity)
        );
    if (schema.type === "array")
        return (
            Array.isArray(value) &&
            value.every((item) => matchesParameter(item, schema.items ?? {}))
        );
    return (
        schema.type === undefined &&
        (schema.anyOf !== undefined || schema.enum !== undefined)
    );
};

/** Report rejected parameters without including caller data in the error. */
const validateParameter = (
    value: unknown,
    schema: ParameterSchema,
    name: string,
    location: "path" | "query",
): void => {
    if (matchesParameter(value, schema)) return;
    throw new RedbarkClientError(
        "validation",
        `Invalid ${location} parameter: ${name}.`,
    );
};
