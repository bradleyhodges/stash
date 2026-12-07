import { timingSafeEqual } from "node:crypto";
import { authenticatedUserId } from "@repo/auth/identity";
import {
    authSessionCookieForRequest,
    canonicalAuthenticationOrigin,
} from "@repo/auth/origin";
import {
    createRestoreEpochAuth,
    type ReadRestoreEpoch,
    RestoreEpochUnavailableError,
} from "@repo/auth/restore-epoch";
import { usableAuthSecret } from "@repo/auth/secret";
import { assertAdministrator } from "@repo/database/jobs/admin";
import { JobAccessError } from "@repo/database/jobs/types";
import { inTransaction } from "@repo/database/transaction";
import type { FastifyRequest, onRequestHookHandler } from "fastify";
import { reportCoreRequestFailure } from "../logging.js";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];
const CSRF_HEADER = "x-portal-csrf-token";
const CSRF_COOKIE = "csrfToken";
const CSRF_TOKEN_FORMAT = /^[A-Za-z0-9]{128}$/;

interface BoundaryOptions {
    readRestoreEpoch?: ReadRestoreEpoch;
    secret?(): string | undefined;
    configuredOrigin?(): Promise<string>;
    checkAdministrator?(actor: string): Promise<void>;
}

interface SessionBoundaryOptions
    extends Omit<BoundaryOptions, "checkAdministrator"> {
    checkUser?(actor: string): Promise<void>;
}

type SessionBoundary = {
    authorize: onRequestHookHandler;
    actor: (request: FastifyRequest) => string;
};

/**
 * Requires a signed session and a current administrator role for each request.
 *
 * @param options - Optional dependencies for checking the session, origin and role.
 * @returns The authorization hook and its request-scoped actor reader.
 */
export const createAdministratorBoundary = (
    options: BoundaryOptions = {},
): SessionBoundary =>
    createSessionBoundary({
        ...options,
        checkUser: options.checkAdministrator ?? assertAdministrator,
    });

/**
 * Resolves existing users from signed sessions and validates origin and CSRF tokens for writes.
 *
 * @param options - Optional dependencies for checking the session, origin and user.
 * @returns The authorization hook and its request-scoped actor reader.
 */
export const createSessionBoundary = (
    options: SessionBoundaryOptions = {},
): SessionBoundary => {
    const actors = new WeakMap<FastifyRequest, string>();
    const sessions = createRestoreEpochAuth(options.readRestoreEpoch);

    return {
        authorize: async (request, reply) => {
            // Keep authenticated responses private even when authorization fails
            reply
                .header("Cache-Control", "private, no-store")
                .header("Vary", "Cookie");
            let csrfInvalid = false;

            try {
                // Resolve the signing secret and canonical origin before accepting credentials
                const secret = (
                    options.secret ?? (() => process.env.AUTH_SECRET)
                )();
                const production = process.env.NODE_ENV === "production";
                if (!secret || (production && !usableAuthSecret(secret)))
                    throw new JobAccessError(
                        "Authentication is temporarily unavailable",
                        503,
                    );

                const origin = canonicalAuthenticationOrigin(
                    await (options.configuredOrigin ?? configuredOrigin)(),
                    `${request.protocol}://${request.host}`,
                    request.host,
                    production,
                );
                if (!origin)
                    throw new JobAccessError(
                        "Configure the application URL to enable authentication",
                        503,
                    );

                // Decode the cookie for this origin and require a user who still has access
                const values = cookies(request.headers.cookie);
                const token = sessionCookie(
                    values,
                    origin.startsWith("https://"),
                );
                let actor: string | null = null;

                try {
                    actor = authenticatedUserId(
                        (await sessions.decode({ token, secret }))?.sub,
                    );
                } catch (error) {
                    if (error instanceof RestoreEpochUnavailableError) {
                        const failure = new JobAccessError(
                            "Authentication is temporarily unavailable",
                            503,
                        );
                        failure.cause = error;
                        throw failure;
                    }
                    actor = null;
                }

                if (!actor)
                    throw new JobAccessError("Sign in to continue", 401);
                await (options.checkUser ?? assertUser)(actor);

                // Require both the canonical origin and the token pair on write methods
                if (!SAFE_METHODS.includes(request.method)) {
                    const submitted = request.headers[CSRF_HEADER];
                    const cookie = values.get(CSRF_COOKIE);

                    if (
                        request.headers.origin !== origin ||
                        !csrfToken(cookie) ||
                        !csrfToken(submitted) ||
                        !timingSafeEqual(
                            Buffer.from(cookie),
                            Buffer.from(submitted),
                        )
                    ) {
                        csrfInvalid = true;
                        throw new JobAccessError(
                            "Reload this page and try again",
                            403,
                        );
                    }
                }

                // Make the identity available only after every applicable check passes
                actors.set(request, actor);
            } catch (error) {
                const status =
                    error instanceof JobAccessError ? error.status : 503;

                if (status >= 500)
                    reportCoreRequestFailure(
                        "session_authorization",
                        error,
                        request,
                        status,
                    );

                return reply.code(status).send({
                    ...(csrfInvalid ? { code: "csrf_invalid" } : {}),
                    error:
                        error instanceof JobAccessError
                            ? error.message
                            : "Administration is temporarily unavailable",
                });
            }
        },
        actor: (request: FastifyRequest): string => {
            const actor = actors.get(request);
            if (!actor) throw new JobAccessError("Sign in to continue", 401);

            return actor;
        },
    };
};

/** Rejects a session whose user was removed after the session was issued. */
const assertUser = async (actor: string): Promise<void> => {
    await inTransaction(async (sql) => {
        if (!(await sql`select id from stash."user" where id=${actor}`).length)
            throw new JobAccessError("Sign in to continue", 401);
    });
};

/** Reads the saved instance URL and its legacy environment fallbacks. */
const configuredOrigin = async (): Promise<string> => {
    const { getInstanceConfig } = await import(
        "@repo/database/instance-config"
    );
    const instance = await getInstanceConfig();

    return (
        instance.instance_url ||
        (process.env.STASH_INSTANCE_URL === undefined
            ? (process.env.STASH_PUBLIC_ORIGIN ??
              process.env.NEXTAUTH_URL ??
              "")
            : "")
    );
};

/**
 * Parses the cookies used for session and CSRF checks.
 *
 * @param raw - The request's Cookie header, when present.
 * @returns The decoded values by unique cookie name.
 * @throws {JobAccessError} If names are repeated or values cannot be decoded.
 */
const cookies = (raw: string | undefined): Map<string, string> => {
    const result = new Map<string, string>();

    for (const part of (raw ?? "").split(";")) {
        const equals = part.indexOf("=");
        if (equals < 0) continue;

        const name = part.slice(0, equals).trim();
        if (result.has(name))
            throw new JobAccessError("Sign in to continue", 401);

        try {
            result.set(name, decodeURIComponent(part.slice(equals + 1).trim()));
        } catch {
            throw new JobAccessError("Sign in to continue", 401);
        }
    }

    return result;
};

/**
 * Reads the signed session from one cookie or a contiguous set of numbered chunks.
 *
 * @param values - The unique decoded request cookies.
 * @param secure - Whether the canonical origin uses HTTPS.
 * @returns The encoded session, if present and complete.
 */
const sessionCookie = (
    values: Map<string, string>,
    secure: boolean,
): string | undefined => {
    const name = authSessionCookieForRequest(secure, [...values.keys()]);
    if (values.has(name)) return values.get(name);

    // A chunked session must have an index for every position beginning at zero
    const chunks = [...values.entries()]
        .filter(([key]) => key.startsWith(`${name}.`))
        .map(([key, value]) => ({ index: key.slice(name.length + 1), value }));
    if (
        !chunks.length ||
        chunks.some((item) => !/^(0|[1-9]\d*)$/.test(item.index))
    )
        return undefined;

    chunks.sort((a, b) => Number(a.index) - Number(b.index));

    return chunks.every((item, index) => Number(item.index) === index)
        ? chunks.map((item) => item.value).join("")
        : undefined;
};

const csrfToken = (value: unknown): value is string =>
    typeof value === "string" && CSRF_TOKEN_FORMAT.test(value);
