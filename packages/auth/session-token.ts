import "server-only";

import { hkdfSync, randomUUID } from "node:crypto";

import { createEncryption } from "@repo/crypto/encryption";
import {
    decode as decodeLegacy,
    type JWT,
    type JWTDecodeParams,
    type JWTEncodeParams,
} from "next-auth/jwt";

const prefix = "stash-session.";
const defaultMaxAge = 30 * 86400;
const clockTolerance = 15;

/** Derive a dedicated envelope key for each purpose passed by the auth framework. */
const sessionEncryption = (secret: string | Buffer, salt = "") => {
    const material = Buffer.from(
        hkdfSync("sha512", secret, salt, "stash:auth:session:v2", 32),
    );
    try {
        return createEncryption(material.toString("hex"));
    } finally {
        material.fill(0);
    }
};

/** Seal the framework's claims with a fresh nonce and its existing session lifetime. */
export const encodeSessionToken = ({
    token,
    secret,
    salt,
    maxAge = defaultMaxAge,
}: JWTEncodeParams): string => {
    const issuedAt = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
        ...token,
        iat: issuedAt,
        exp: issuedAt + maxAge,
        jti: randomUUID(),
    });
    return prefix + sessionEncryption(secret, salt).encrypt(payload);
};

/**
 * Read NextAuth's existing session format during upgrade. A current token must
 * authenticate with the current codec and satisfy the same clock tolerance.
 */
export const decodeSessionToken = async (
    params: JWTDecodeParams,
): Promise<JWT | null> => {
    const { token, secret, salt } = params;
    if (!token) return null;
    if (!token.startsWith(prefix)) return decodeLegacy(params);
    if (!token.startsWith(`${prefix}v2.`)) return null;

    // Authenticate before parsing any claims and never retry with the legacy reader.
    const payload = sessionEncryption(secret, salt).decrypt(
        token.slice(prefix.length),
    );
    const claims: JWT = JSON.parse(payload);
    if (!claims || typeof claims !== "object" || Array.isArray(claims))
        return null;

    const now = Math.floor(Date.now() / 1000);
    const { exp, iat, nbf } = claims;
    if (
        typeof iat !== "number" ||
        !Number.isFinite(iat) ||
        typeof exp !== "number" ||
        !Number.isFinite(exp) ||
        exp <= now - clockTolerance ||
        (nbf !== undefined &&
            (typeof nbf !== "number" ||
                !Number.isFinite(nbf) ||
                nbf > now + clockTolerance))
    )
        return null;

    return claims;
};
