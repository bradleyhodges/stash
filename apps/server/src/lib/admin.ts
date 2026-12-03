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
async function assertUser(actor: string) {
    await inTransaction(async (sql) => {
        if (!(await sql`select id from stash."user" where id=${actor}`).length)
            throw new JobAccessError("Sign in to continue", 401);
    });
}
async function configuredOrigin() {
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
}
function cookies(raw: string | undefined): Map<string, string> {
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
}
function sessionCookie(values: Map<string, string>, secure: boolean) {
    const name = authSessionCookieForRequest(secure, [...values.keys()]);
    if (values.has(name)) return values.get(name);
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
}
const csrfToken = (value: unknown): value is string =>
    typeof value === "string" && /^[A-Za-z0-9]{128}$/.test(value);

/** Existing signed-session cookies supply identity; database roles supply current authority. */
export function createAdministratorBoundary(options: BoundaryOptions = {}): {
    authorize: onRequestHookHandler;
    actor(request: FastifyRequest): string;
} {
    return createSessionBoundary({
        ...options,
        checkUser: options.checkAdministrator ?? assertAdministrator,
    });
}

/** Signed session plus a live user lookup; all write methods retain origin and CSRF checks. */
export function createSessionBoundary(options: SessionBoundaryOptions = {}): {
    authorize: onRequestHookHandler;
    actor(request: FastifyRequest): string;
} {
    const actors = new WeakMap<FastifyRequest, string>();
    const sessions = createRestoreEpochAuth(options.readRestoreEpoch);

    return {
        authorize: async (request, reply) => {
            reply
                .header("Cache-Control", "private, no-store")
                .header("Vary", "Cookie");
            let csrfInvalid = false;
            try {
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
                if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
                    const submitted = request.headers["x-portal-csrf-token"];
                    const cookie = values.get("csrfToken");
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
        actor(request) {
            const actor = actors.get(request);
            if (!actor) throw new JobAccessError("Sign in to continue", 401);

            return actor;
        },
    };
}
