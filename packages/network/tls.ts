import type { ConnectionOptions } from "node:tls";

const certificateErrors = new Set([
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

export const chaChaTls = {
    minVersion: "TLSv1.3",
    ciphers: "TLS_CHACHA20_POLY1305_SHA256",
} as const satisfies TlsPolicy;

export const hybridTls = {
    ...chaChaTls,
    ecdhCurve: "X25519MLKEM768",
} as const satisfies TlsPolicy;

/** Resolve the configured TLS override before creating a connection. */
export const selectTlsPolicy = (
    policy: TlsPolicySelection | undefined,
    origin: string,
): TlsPolicy | undefined =>
    typeof policy === "function" ? policy(origin) : policy;

/** Identify a TLS or certificate failure from native fetch or an HTTPS SDK. */
export const tlsErrorCause = (error: unknown): Error | undefined => {
    const cause = error instanceof TypeError ? error.cause : error;
    if (
        cause instanceof Error &&
        "code" in cause &&
        typeof cause.code === "string" &&
        (/^(?:ERR_SSL_|ERR_TLS_|CERT_)/.test(cause.code) ||
            certificateErrors.has(cause.code) ||
            (cause.code === "EPROTO" &&
                /SSL routines|TLS alert/i.test(cause.message)))
    )
        return cause;

    return undefined;
};
