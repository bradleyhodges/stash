import "server-only";

import { hkdfSync, randomUUID } from "node:crypto";
import { createEncryption, type Encryption } from "@repo/crypto/encryption";
import {
    decode as decodeLegacy,
    type JWT,
    type JWTDecodeParams,
    type JWTEncodeParams,
} from "next-auth/jwt";

const TOKEN_PREFIX = "stash-session.";
const TOKEN_V2_PREFIX = `${TOKEN_PREFIX}v2.`;
const DEFAULT_MAX_AGE_SECONDS = 30 * 86_400;
const CLOCK_TOLERANCE_SECONDS = 15;

/**
 * Seal session claims with the configured lifetime and a fresh token identity.
 *
 * @param params - The framework's claims, encryption inputs and optional maximum age.
 *
 * @returns A current-format authenticated session token.
 */
export const encodeSessionToken = (params: JWTEncodeParams): string => {
    const { token, secret, salt, maxAge = DEFAULT_MAX_AGE_SECONDS } = params;

    // Issue replacement timestamps and a fresh identifier for this token
    const issuedAt = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
        ...token,
        iat: issuedAt,
        exp: issuedAt + maxAge,
        jti: randomUUID(),
    });

    return TOKEN_PREFIX + sessionEncryption(secret, salt).encrypt(payload);
};

/**
 * Read NextAuth's existing session format during upgrade. A current token must
 * authenticate with the current codec and satisfy the same clock tolerance.
 *
 * @param params - The framework's token and encryption inputs.
 *
 * @returns Authenticated claims or null if no valid session is present.
 *
 * @throws {Error} If authenticated decryption or decoding rejects the token.
 */
export const decodeSessionToken = async (
    params: JWTDecodeParams,
): Promise<JWT | null> => {
    const { token, secret, salt } = params;
    if (!token) return null;

    // Choose a decoder by format before any decryption attempt
    if (!token.startsWith(TOKEN_PREFIX)) return decodeLegacy(params);
    if (!token.startsWith(TOKEN_V2_PREFIX)) return null;

    // Authenticate ciphertext before trusting its JSON structure
    const payload = sessionEncryption(secret, salt).decrypt(
        token.slice(TOKEN_PREFIX.length),
    );
    const claims: unknown = JSON.parse(payload);
    if (!claims || typeof claims !== "object" || Array.isArray(claims))
        return null;

    // Retain framework claims while enforcing the session timestamps here
    const jwt = claims as JWT;
    const now = Math.floor(Date.now() / 1000);
    const { exp, iat, nbf } = jwt;
    if (
        typeof iat !== "number" ||
        !Number.isFinite(iat) ||
        typeof exp !== "number" ||
        !Number.isFinite(exp) ||
        exp <= now - CLOCK_TOLERANCE_SECONDS ||
        (nbf !== undefined &&
            (typeof nbf !== "number" ||
                !Number.isFinite(nbf) ||
                nbf > now + CLOCK_TOLERANCE_SECONDS))
    )
        return null;

    return jwt;
};

/**
 * Derive a dedicated envelope key for the framework's session purpose.
 *
 * @param secret - The deployment's authentication secret.
 * @param salt - The optional purpose salt supplied by the framework.
 *
 * @returns Encryption operations bound to the derived key.
 */
const sessionEncryption = (
    secret: string | Buffer,
    salt: string = "",
): Encryption => {
    const material = Buffer.from(
        hkdfSync("sha512", secret, salt, "stash:auth:session:v2", 32),
    );

    try {
        return createEncryption(material.toString("hex"));
    } finally {
        // Drop the temporary key bytes once the encryption operations own their key
        material.fill(0);
    }
};
