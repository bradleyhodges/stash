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
    } catch {
        reportWealthFailure("resolve_user");
        throw new WealthAccessError(
            "Financial data is temporarily unavailable",
            503,
        );
    }
    if (!data)
        throw new WealthAccessError("Sign in to access your finances", 401);
    return data.id;
}

/** Diagnostics deliberately omit SQL messages, request bodies, identifiers and financial values. */
export function reportWealthFailure(operation: string, code?: string): void {
    applicationLogger().error("wealth.failed", { operation, code });
    captureSentryException(new Error(`Wealth ${operation} failed`), {
        tags: { feature: "wealth", operation, code: code ?? "unknown" },
    });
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
        reportWealthFailure("read");
        throw new WealthAccessError(
            error instanceof DomainError
                ? error.message
                : "Your finances could not be loaded. Try again shortly",
            error instanceof DomainError ? error.status : 503,
        );
    }
    const parsed = wealthStateSchema.safeParse(data);
    if (!parsed.success) {
        reportWealthFailure("validate_response");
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
        reportWealthFailure("command", code);
        throw new WealthAccessError(
            "Your update could not be completed. Retry using the same request",
            503,
        );
    }
}
