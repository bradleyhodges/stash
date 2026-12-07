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

import { BlockList, isIP } from "node:net";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export type TrustProxy = (address: string, hop: number) => boolean;

/**
 * Builds the trusted proxy policy from a hop count or address ranges.
 *
 * @param value - The proxy policy setting, defaulting to TRUST_PROXY.
 *
 * @returns False for direct connections or a predicate for trusted proxies.
 *
 * @throws {Error} If an address or CIDR entry is malformed.
 */
export const trustProxyFromEnv = (
    value: string | undefined = process.env.TRUST_PROXY,
): false | TrustProxy => {
    const setting = value?.trim().toLowerCase();
    if (!setting || setting === "false" || setting === "0") return false;

    // Interpret true as one proxy hop and decimal values as an explicit hop limit
    const hops =
        setting === "true" ? 1 : /^\d+$/.test(setting) ? Number(setting) : null;
    if (hops !== null) return (_address, hop) => hop < hops;

    // Register validated addresses and subnets before trusting forwarded metadata
    const proxies = new BlockList();
    for (const entry of setting.split(",").map((part) => part.trim())) {
        const [address = "", prefix, ...extra] = entry.split("/");
        const family = isIP(address);
        // Reject ambiguous prefixes that could otherwise be read as a zero-width subnet
        const bits =
            prefix === undefined || !/^\d{1,3}$/.test(prefix)
                ? undefined
                : Number(prefix);
        const maxBits = family === 6 ? 128 : 32;
        if (
            !family ||
            extra.length > 0 ||
            (prefix !== undefined && (bits === undefined || bits > maxBits))
        ) {
            throw new Error(
                `TRUST_PROXY: "${entry}" is not an IP address or CIDR range. Use true, a hop count, or a comma-separated list of proxy IPs/CIDRs.`,
            );
        }
        const type = family === 6 ? "ipv6" : "ipv4";
        if (bits === undefined) proxies.addAddress(address, type);
        else proxies.addSubnet(address, bits, type);
    }

    return (address) => {
        const peer = unmapped(address);
        const family = isIP(peer);

        return !!family && proxies.check(peer, family === 6 ? "ipv6" : "ipv4");
    };
};

interface RequestPeer {
    headers: Record<string, string | string[] | undefined>;
    socket: { remoteAddress?: string | undefined };
}

/**
 * Resolves the handshake host using the same trusted-proxy rules as Fastify.
 *
 * @param req - The incoming handshake headers and peer address.
 * @param trust - The policy for accepting a forwarded host from that peer.
 *
 * @returns The last forwarded host from a trusted peer or the direct host.
 */
export const requestHost = (
    req: RequestPeer,
    trust: false | TrustProxy = trustProxyFromEnv(),
): string | undefined => {
    const forwarded = req.headers["x-forwarded-host"];
    const peer = req.socket.remoteAddress;

    if (typeof forwarded === "string" && trust && peer && trust(peer, 0))
        return forwarded.split(",").pop()?.trim();

    const host = req.headers.host;

    return typeof host === "string" ? host : undefined;
};

/**
 * Parses explicit credentialed origins using browser URL serialization.
 *
 * @param value - The comma-separated origins, defaulting to CORS_ORIGIN.
 *
 * @returns The normalized HTTP or HTTPS origins, excluding the public wildcard.
 *
 * @throws {Error} If an entry is malformed or contains credentials or a path.
 */
export const configuredOrigins = (
    value: string | undefined = process.env.CORS_ORIGIN,
): string[] =>
    (value ?? "")
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => entry && entry !== "*")
        .map((entry) => {
            const url = URL.parse(entry);
            if (
                !url ||
                (url.protocol !== "http:" && url.protocol !== "https:") ||
                url.username ||
                url.password ||
                url.hostname.includes("*") ||
                url.href !== `${url.origin}/`
            )
                throw new Error("Invalid CORS_ORIGIN");

            return url.origin;
        });

/** CORS_ORIGIN=* lets any page read responses to requests that carry no cookie. */
export const corsAllowsAnyOrigin = (): boolean =>
    (process.env.CORS_ORIGIN ?? "")
        .split(",")
        .some((entry) => entry.trim() === "*");

/**
 * Checks the receiving host and the configured allowlist for an exact origin match.
 *
 * @param origin - The origin supplied by the browser.
 * @param host - The receiving host under the proxy trust policy.
 * @param origins - The allowed additional origins.
 *
 * @returns Whether the origin is permitted.
 */
export const isTrustedOrigin = (
    origin: string,
    host: string | undefined,
    origins: readonly string[] = configuredOrigins(),
): boolean => {
    if (host && (origin === `http://${host}` || origin === `https://${host}`))
        return true;

    return origins.includes(origin);
};

interface RequestShape {
    method: string;
    host?: string;
    headers: Record<string, string | string[] | undefined>;
}

/**
 * Requires trusted origin metadata for write requests that carry cookies.
 *
 * @param request - The method, receiving host and browser headers.
 * @param origins - The explicit origin allowlist.
 *
 * @returns Whether the cookie-bearing write must be rejected as cross-site.
 */
export const isCrossSiteCookieWrite = (
    request: RequestShape,
    origins: readonly string[] = configuredOrigins(),
): boolean => {
    if (!UNSAFE_METHODS.has(request.method)) return false;

    if (!request.headers.cookie) return false;

    const origin = request.headers.origin;
    if (typeof origin === "string")
        return !isTrustedOrigin(origin, request.host, origins);

    // Require same-origin browser metadata when the Origin header is absent
    return request.headers["sec-fetch-site"] !== "same-origin";
};

/** Maps IPv4-mapped socket addresses to the IPv4 form used in the allowlist. */
const unmapped = (address: string): string =>
    address.startsWith("::ffff:") && isIP(address.slice(7)) === 4
        ? address.slice(7)
        : address;
