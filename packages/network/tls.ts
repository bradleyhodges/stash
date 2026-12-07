import type { ConnectionOptions } from "node:tls";

export { CHACHA_TLS as chaChaTls, HYBRID_TLS as hybridTls };

const CERTIFICATE_ERRORS = new Set([
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "SELF_SIGNED_CERT_IN_CHAIN",
    "UNABLE_TO_GET_ISSUER_CERT",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

/** Override TLS protocol negotiation for a known HTTPS origin. */
export type TlsPolicy = Pick<
    ConnectionOptions,
    "ciphers" | "ecdhCurve" | "minVersion"
>;

/** Select a TLS override for every origin or for individual verified providers. */
export type TlsPolicySelection =
    | TlsPolicy
    | ((origin: string) => TlsPolicy | undefined);

const CHACHA_TLS = {
    minVersion: "TLSv1.3",
    ciphers: "TLS_CHACHA20_POLY1305_SHA256",
} as const satisfies TlsPolicy;

const HYBRID_TLS = {
    ...CHACHA_TLS,
    ecdhCurve: "X25519MLKEM768",
} as const satisfies TlsPolicy;

/**
 * Resolve the TLS override for a connection before creating its socket.
 *
 * @param policy - A fixed override or an origin-specific selector.
 * @param origin - The canonical HTTPS origin for this connection.
 *
 * @returns The override, if the connection has one.
 */
export const selectTlsPolicy = (
    policy: TlsPolicySelection | undefined,
    origin: string,
): TlsPolicy | undefined =>
    typeof policy === "function" ? policy(origin) : policy;

/**
 * Identify a TLS or certificate failure from native fetch or an HTTPS SDK.
 *
 * @param error - The error reported by either transport.
 *
 * @returns The underlying TLS failure when its code or alert identifies it.
 */
export const tlsErrorCause = (error: unknown): Error | undefined => {
    // Native fetch wraps socket failures in a TypeError
    const cause = error instanceof TypeError ? error.cause : error;

    // Require evidence of a TLS alert when the runtime reports a generic EPROTO
    if (
        cause instanceof Error &&
        "code" in cause &&
        typeof cause.code === "string" &&
        (/^(?:ERR_SSL_|ERR_TLS_|CERT_)/.test(cause.code) ||
            CERTIFICATE_ERRORS.has(cause.code) ||
            (cause.code === "EPROTO" &&
                /SSL routines|TLS alert/i.test(cause.message)))
    )
        return cause;

    return undefined;
};
