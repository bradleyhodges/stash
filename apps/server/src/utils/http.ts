/**
 * @license
 * Copyright (c) 2026 Bradley Hodges. All rights reserved.
 *
 * Portions of this code are derived from `connorgallopo/Tracearr`:
 * Copyright (c) 2025 Connor Gallopo.
 * Licensed under the AGPL-3.0 license.
 *
 * Original source available at: https://github.com/connorgallopo/Tracearr
 *
 * Use of this source code is governed by an AGPL-3.0 license that can be
 * found in the LICENSE file in the root directory of this source tree.
 */

/**
 * HTTP Client Utilities
 *
 * Provides a consistent interface for making HTTP requests with:
 * - Automatic error handling and typed errors
 * - Service-specific error codes integration
 * - Support for JSON and text response handling
 * - Request timeout support
 */

import type { FastifyRequest } from "fastify";
import { ExternalServiceError } from "./errors";

function firstForwardedValue(
    header: string | string[] | undefined,
): string | undefined {
    return (Array.isArray(header) ? header[0] : header)?.split(",")[0]?.trim();
}

/**
 * Client-facing scheme for a request, from x-forwarded-proto (validated
 * http/https, first value of a comma list) falling back to the socket
 * protocol. Shared by the URL Better Auth derives its origin from and by the
 * per-request cookie Secure flag in createBetterAuthHandler, so the two can
 * never disagree.
 */
export function deriveScheme(request: FastifyRequest): string {
    const proto = firstForwardedValue(request.headers["x-forwarded-proto"]);
    if (proto === "https" || proto === "http") return proto;
    // With a trusted proxy request.protocol is that proxy's x-forwarded-proto, garbage included.
    return request.protocol === "https" ? "https" : "http";
}

/**
 * HTTP client error with service context
 */
export class HttpClientError extends Error {
    public readonly statusCode: number;
    public readonly statusText: string;
    public readonly service: string;
    public readonly url: string;
    public readonly responseBody?: string;

    constructor(options: {
        service: string;
        statusCode: number;
        statusText: string;
        url: string;
        message?: string;
        responseBody?: string;
    }) {
        const message =
            options.message ||
            `${options.service} request failed: ${options.statusCode} ${options.statusText}`;
        super(message);
        this.name = "HttpClientError";
        this.service = options.service;
        this.statusCode = options.statusCode;
        this.statusText = options.statusText;
        this.url = options.url;
        this.responseBody = options.responseBody;

        Error.captureStackTrace(this, this.constructor);
        Object.setPrototypeOf(this, HttpClientError.prototype);
    }

    /**
     * Convert to ExternalServiceError for known services
     */
    toExternalServiceError(): ExternalServiceError | this {
        if (
            this.service === "stashPro" ||
            this.service === "coinmarketcap" ||
            this.service === "goldapi" ||
            this.service === "openai" ||
            this.service === "redbark" ||
            this.service === "stripe"
        ) {
            return new ExternalServiceError(this.service, this.message);
        }
        return this;
    }
}

export function isHttpStatus(error: unknown, ...statuses: number[]): boolean {
    return (
        error instanceof HttpClientError && statuses.includes(error.statusCode)
    );
}

/**
 * Options for HTTP requests
 */
export interface HttpRequestOptions extends Omit<RequestInit, "signal"> {
    /** Service name for error messages */
    service?: string;
    /** Request timeout in milliseconds. Defaults to 30 s; 0 disables it. */
    timeout?: number;
    /** Whether to include response body in errors */
    includeBodyInError?: boolean;
}

/**
 * Check if response is OK, throw HttpClientError if not
 */
async function assertResponseOk(
    response: Response,
    url: string,
    options: HttpRequestOptions,
): Promise<void> {
    if (response.ok) return;

    let responseBody: string | undefined;
    if (options.includeBodyInError) {
        try {
            responseBody = await response.text();
        } catch {
            // Ignore - body might already be consumed or unavailable
        }
    }

    throw new HttpClientError({
        service: options.service || "API",
        statusCode: response.status,
        statusText: response.statusText,
        url,
        responseBody,
    });
}

/**
 * Create an AbortSignal with timeout
 */
function createTimeoutSignal(timeoutMs: number): AbortSignal {
    return AbortSignal.timeout(timeoutMs);
}

/**
 * Fetch JSON data from a URL
 *
 * @example
 * const data = await fetchJson<UserResponse>('https://api.example.com/user', {
 *   service: 'example',
 *   headers: { 'Authorization': 'Bearer token' }
 * });
 */
export async function fetchJson<T>(
    url: string,
    options: HttpRequestOptions = {},
): Promise<T> {
    const { timeout = 30_000, ...fetchOptions } = options;

    const response = await fetch(url, {
        ...fetchOptions,
        signal: timeout ? createTimeoutSignal(timeout) : undefined,
    });

    await assertResponseOk(response, url, options);

    return response.json() as Promise<T>;
}

/**
 * Fetch text content from a URL
 *
 * @example
 * const xml = await fetchText('https://api.example.com/data.xml', {
 *   service: 'example'
 * });
 */
export async function fetchText(
    url: string,
    options: HttpRequestOptions = {},
): Promise<string> {
    const { timeout = 30_000, ...fetchOptions } = options;

    const response = await fetch(url, {
        ...fetchOptions,
        signal: timeout ? createTimeoutSignal(timeout) : undefined,
    });

    await assertResponseOk(response, url, options);

    return response.text();
}

/**
 * Helper to create common headers for JSON APIs
 */
export function jsonHeaders(token?: string): Record<string, string> {
    const headers: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/json",
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    return headers;
}
