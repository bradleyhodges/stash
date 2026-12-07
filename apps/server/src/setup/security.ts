import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { canonicalAuthenticationOrigin } from "@repo/auth/origin";
import { usableAuthSecret } from "@repo/auth/secret";
import type { FastifyRequest } from "fastify";
import { SetupError } from "./errors.js";

const SETUP_COOKIE_NAME = "stashSetup";
const SETUP_COOKIE_MAX_AGE_SECONDS = 30 * 60;
const SETUP_TOKEN_LIFETIME_MS = SETUP_COOKIE_MAX_AGE_SECONDS * 1_000;

export interface SetupSecurityOptions {
    secret?: () => string | undefined;
    origin?: string;
    clock?: () => number;
}

interface SetupSecurity {
    origin: (request: FastifyRequest) => string;
    requireOrigin: (request: FastifyRequest) => void;
    requireCsrf: (request: FastifyRequest) => string;
    token: (request: FastifyRequest) => string;
    cookie: (request: FastifyRequest, value?: string) => string;
}

/**
 * Reads a request cookie when its name appears exactly once.
 *
 * @param request - The request carrying the Cookie header.
 * @param name - The setup or recovery cookie name.
 *
 * @returns The saved value, or undefined for a missing or ambiguous cookie.
 */
export const readSetupCookie = (
    request: FastifyRequest,
    name: string,
): string | undefined => {
    const values = (request.headers.cookie ?? "")
        .split(";")
        .map((part) => part.trim())
        .filter((part) => part.startsWith(`${name}=`));
    return values.length === 1 ? values[0].slice(name.length + 1) : undefined;
};

/**
 * Creates the signed CSRF and origin checks shared by setup and recovery admission.
 *
 * @param options - The configured public origin, signing secret and clock overrides.
 *
 * @returns Request origin, proof validation and cookie utilities.
 */
export const createSetupSecurity = (
    options: SetupSecurityOptions,
): SetupSecurity => {
    const clock = options.clock ?? Date.now;
    const production = process.env.NODE_ENV === "production";

    /** Require the configured public origin before issuing setup credentials in production. */
    const origin = (request: FastifyRequest): string => {
        const value = canonicalAuthenticationOrigin(
            options.origin ?? "",
            `${request.protocol}://${request.host}`,
            request.host,
            production,
        );
        if (!value) throw new SetupError("unavailable", 503);

        return value;
    };

    /** Bind the proof to the setup origin and the supplied nonce. */
    const signature = (
        value: string,
        request: FastifyRequest,
        algorithm: "sha256" | "sha512" = "sha512",
    ): string => {
        const secret = (options.secret ?? (() => process.env.AUTH_SECRET))();
        if (
            !secret ||
            secret.length < 32 ||
            (production && !usableAuthSecret(secret))
        )
            throw new SetupError("unavailable", 503);

        return createHmac(algorithm, secret)
            .update(`stash:setup:${origin(request)}:${value}`)
            .digest("hex");
    };

    /** Verifies a syntactically valid proof within its original issuance window. */
    const validToken = (
        token: unknown,
        request: FastifyRequest,
    ): token is string => {
        if (
            typeof token !== "string" ||
            !/^\d{13}\.[a-f0-9]{64}\.(?:[a-f0-9]{64}|[a-f0-9]{128})$/.test(
                token,
            )
        )
            return false;

        // Reject expired and future proofs before spending work on verification
        const [issued, nonce, supplied] = token.split(".");
        if (
            Number(issued) > clock() ||
            clock() - Number(issued) >= SETUP_TOKEN_LIFETIME_MS
        )
            return false;

        // Allow a form issued by the previous signing algorithm to finish within its window
        const algorithm = supplied.length === 64 ? "sha256" : "sha512";
        return timingSafeEqual(
            Buffer.from(signature(`${issued}.${nonce}`, request, algorithm)),
            Buffer.from(supplied),
        );
    };

    /** Operation cookies use exact Origin checks after setup CSRF rotates or expires. */
    const requireOrigin = (request: FastifyRequest): void => {
        if (request.headers.origin !== origin(request))
            throw new SetupError("csrf_invalid", 403);
    };

    /** Requires the submitted proof to match a valid cookie from the canonical origin. */
    const requireCsrf = (request: FastifyRequest): string => {
        requireOrigin(request);
        const submitted = request.headers["x-stash-setup-token"];
        if (
            !validToken(submitted, request) ||
            readSetupCookie(request, SETUP_COOKIE_NAME) !== submitted
        )
            throw new SetupError("csrf_invalid", 403);

        return submitted;
    };

    /** Reuses a valid proof so multiple open setup forms can finish within the same window. */
    const token = (request: FastifyRequest): string => {
        const saved = readSetupCookie(request, SETUP_COOKIE_NAME);
        if (validToken(saved, request)) return saved;

        const value = `${clock()}.${randomBytes(32).toString("hex")}`;
        return `${value}.${signature(value, request)}`;
    };

    const cookie = (request: FastifyRequest, value?: string): string =>
        `${SETUP_COOKIE_NAME}=${value ?? ""}; Path=/_core/setup; HttpOnly; SameSite=Strict; Max-Age=${value ? SETUP_COOKIE_MAX_AGE_SECONDS : 0}${origin(request).startsWith("https://") ? "; Secure" : ""}`;

    return { origin, requireOrigin, requireCsrf, token, cookie };
};
