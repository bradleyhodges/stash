import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { canonicalAuthenticationOrigin } from "@repo/auth/origin";
import { usableAuthSecret } from "@repo/auth/secret";
import type { FastifyRequest } from "fastify";

import { SetupError } from "./errors.js";

const cookieName = "stashSetup";
const lifetime = 30 * 60_000;
export interface SetupSecurityOptions {
    secret?: () => string | undefined;
    origin?: string;
    clock?: () => number;
}

/** Ambiguous duplicate cookies never authenticate a request. */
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

/** Share setup's signed CSRF and canonical origin checks with recovery admission. */
export const createSetupSecurity = (options: SetupSecurityOptions) => {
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
        const [issued, nonce, supplied] = token.split(".");
        if (Number(issued) > clock() || clock() - Number(issued) >= lifetime)
            return false;
        // Allow an already open setup form to finish within the original expiry window.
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
    const requireCsrf = (request: FastifyRequest): string => {
        requireOrigin(request);
        const submitted = request.headers["x-stash-setup-token"];
        if (
            !validToken(submitted, request) ||
            readSetupCookie(request, cookieName) !== submitted
        )
            throw new SetupError("csrf_invalid", 403);
        return submitted;
    };
    const token = (request: FastifyRequest): string => {
        const saved = readSetupCookie(request, cookieName);
        if (validToken(saved, request)) return saved;
        const value = `${clock()}.${randomBytes(32).toString("hex")}`;
        return `${value}.${signature(value, request)}`;
    };
    const cookie = (request: FastifyRequest, value?: string): string =>
        `${cookieName}=${value ?? ""}; Path=/_core/setup; HttpOnly; SameSite=Strict; Max-Age=${value ? 1800 : 0}${origin(request).startsWith("https://") ? "; Secure" : ""}`;
    return { origin, requireOrigin, requireCsrf, token, cookie };
};
