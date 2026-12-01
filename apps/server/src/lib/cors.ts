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

/** proxy-addr hands Fastify IPv4 peers in their IPv6-mapped form. */
function unmapped(address: string): string {
    return address.startsWith("::ffff:") && isIP(address.slice(7)) === 4
        ? address.slice(7)
        : address;
}

export function trustProxyFromEnv(
    value = process.env.TRUST_PROXY,
): false | TrustProxy {
    const setting = value?.trim().toLowerCase();
    if (!setting || setting === "false" || setting === "0") return false;
    const hops =
        setting === "true" ? 1 : /^\d+$/.test(setting) ? Number(setting) : null;
    if (hops !== null) return (_address, hop) => hop < hops;

    const proxies = new BlockList();
    for (const entry of setting.split(",").map((part) => part.trim())) {
        const [address = "", prefix, ...extra] = entry.split("/");
        const family = isIP(address);
        // Number('') and Number('-0') are 0, which would trust every peer.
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
}

/**
 * The host a handshake was addressed to, read the way Fastify's request.host reads it:
 * x-forwarded-host (its last entry) only from a peer TRUST_PROXY trusts, else Host.
 */
export function requestHost(
    req: {
        headers: Record<string, string | string[] | undefined>;
        socket: { remoteAddress?: string | undefined };
    },
    trust: false | TrustProxy = trustProxyFromEnv(),
): string | undefined {
    const forwarded = req.headers["x-forwarded-host"];
    const peer = req.socket.remoteAddress;

    if (typeof forwarded === "string" && trust && peer && trust(peer, 0)) {
        return forwarded.split(",").pop()?.trim();
    }
    const host = req.headers.host;

    return typeof host === "string" ? host : undefined;
}

/** Parse configured credentialed origins using the same serialization as browsers. */
export const configuredOrigins = (value = process.env.CORS_ORIGIN): string[] =>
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
export function corsAllowsAnyOrigin(): boolean {
    return (process.env.CORS_ORIGIN ?? "")
        .split(",")
        .some((entry) => entry.trim() === "*");
}

export function isTrustedOrigin(
    origin: string,
    host: string | undefined,
    origins: readonly string[] = configuredOrigins(),
): boolean {
    if (host && (origin === `http://${host}` || origin === `https://${host}`))
        return true;

    return origins.includes(origin);
}

interface RequestShape {
    method: string;
    host?: string;
    headers: Record<string, string | string[] | undefined>;
}

/** Require a trusted Origin or same-origin browser metadata before accepting a cookie-bearing write. */
export const isCrossSiteCookieWrite = (
    request: RequestShape,
    origins: readonly string[] = configuredOrigins(),
): boolean => {
    if (!UNSAFE_METHODS.has(request.method)) return false;

    if (!request.headers.cookie) return false;

    const origin = request.headers.origin;
    if (typeof origin === "string")
        return !isTrustedOrigin(origin, request.host, origins);
    // Cookies alone give no provenance when a browser or intermediary omits these headers.
    return request.headers["sec-fetch-site"] !== "same-origin";
};
