import "server-only";

import { getSession } from "@repo/auth";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { userInStash } from "@repo/database/drizzle/schema";
import { DomainError } from "@repo/database/query";
import { IdentifierError } from "@repo/database/records/identifiers";
import {
    privateWealthCommand,
    publicWealthResult,
    publicWealthState,
} from "@repo/database/records/wire/wealth";
import { readWealth } from "@repo/database/wealth/read";
import type { WealthReadScope } from "@repo/database/wealth/scopes";
import { writeWealth } from "@repo/database/wealth/write";
import { captureSentryException } from "@repo/observability/error";
import { safeErrorDetails } from "@repo/observability/log-record";
import { applicationLogger } from "@repo/observability/server";

import { wealthStateSchema } from "./schemas";
import { WealthAccessError } from "./security";
import type { WealthCommand, WealthResult, WealthState } from "./types";

export { WealthAccessError } from "./security";

/** Resolve a signed NextAuth subject and verify it still exists, without email fallback. */
export async function requireWealthUser(): Promise<string> {
    const session = await getSession();
    const id = session?.user?.id;
    if (typeof id !== "string" || !id || id.length > 128)
        throw new WealthAccessError("Sign in to access your finances", 401);
    let data: { id: string } | null;
    try {
        data = await queryOne<{ id: string }>(
            getDatabase(),
            sql`select id from ${userInStash} where id = ${id} limit 1`,
            AbortSignal.timeout(10_000),
        );
    } catch (error) {
        reportWealthFailure("resolve_user", error, { userId: id });
        throw new WealthAccessError(
            "Financial data is temporarily unavailable",
            503,
        );
    }
    if (!data)
        throw new WealthAccessError("Sign in to access your finances", 401);

    return data.id;
}

/**
 * Records the failure with its error, stack, SQL statement and parameters for
 * administrators. Credential-shaped values are redacted by the log contract.
 */
export function reportWealthFailure(
    operation: string,
    error?: unknown,
    context?: Record<string, unknown>,
): void {
    const details = safeErrorDetails(error);
    applicationLogger().error("wealth.failed", {
        ...details,
        operation,
        context,
    });
    captureSentryException(
        error instanceof Error
            ? error
            : new Error(`Wealth ${operation} failed`),
        {
            tags: {
                feature: "wealth",
                operation,
                code: details.code ?? "unknown",
            },
            ...(error instanceof Error || error === undefined
                ? {}
                : { extra: { error: details.error } }),
            ...(context ? { contexts: { wealth: context } } : {}),
        },
    );
}

export async function readWealthState(
    userId: string,
    page = 1,
    limit = 100,
    scope: WealthReadScope = "all",
): Promise<WealthState> {
    let data: WealthState;
    try {
        data = publicWealthState(await readWealth(userId, page, limit, scope));
    } catch (error) {
        reportWealthFailure("read", error, { userId, page, limit, scope });
        throw new WealthAccessError(
            error instanceof DomainError
                ? error.message
                : "Your finances could not be loaded. Try again shortly",
            error instanceof DomainError ? error.status : 503,
        );
    }
    const parsed = wealthStateSchema.safeParse(data);
    if (!parsed.success) {
        reportWealthFailure("validate_response", parsed.error, {
            userId,
            page,
            limit,
            scope,
        });
        throw new WealthAccessError(
            "Financial records need attention before they can be displayed",
            503,
        );
    }

    return parsed.data;
}

export async function executeWealthCommand(
    userId: string,
    command: WealthCommand,
): Promise<WealthResult> {
    try {
        return publicWealthResult(
            command,
            await writeWealth(userId, privateWealthCommand(command)),
        );
    } catch (error) {
        if (error instanceof IdentifierError)
            throw new WealthAccessError(error.message, 400);
        if (error instanceof DomainError)
            throw new WealthAccessError(error.message, error.status);
        const code =
            error &&
            typeof error === "object" &&
            "code" in error &&
            typeof error.code === "string"
                ? error.code
                : "unknown";
        if (["23514", "23502", "22003"].includes(code))
            throw new WealthAccessError(
                "Check the amounts and required fields",
                400,
            );
        reportWealthFailure("command", error, {
            userId,
            command,
        });
        throw new WealthAccessError(
            "Your update could not be completed. Retry using the same request",
            503,
        );
    }
}
