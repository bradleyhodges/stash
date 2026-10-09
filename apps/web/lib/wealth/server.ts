import "server-only";
import { getSession } from "@repo/auth";
import { createSupabaseServiceClient, type Json } from "@repo/database";
import { captureSentryException } from "@repo/observability/error";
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
    const db = await createSupabaseServiceClient();
    const { data, error } = await db
        .from("User")
        .select("id")
        .eq("id", id)
        .abortSignal(AbortSignal.timeout(10_000))
        .maybeSingle();
    if (error) {
        reportWealthFailure("resolve_user", error.code);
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
    captureSentryException(new Error(`Wealth ${operation} failed`), {
        tags: { feature: "wealth", operation, code: code ?? "unknown" },
    });
}

export async function readWealthState(
    userId: string,
    page = 1,
    limit = 100,
): Promise<WealthState> {
    const db = await createSupabaseServiceClient();
    const { data, error } = await db
        .rpc("wealth_state", { p_user: userId, p_page: page, p_limit: limit })
        .abortSignal(AbortSignal.timeout(15_000));
    if (error) {
        reportWealthFailure("read", error.code);
        throw new WealthAccessError(
            "Your finances could not be loaded. Try again shortly",
            503,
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

const safeDatabaseMessages = new Set([
    "Invalid balance source",
    "Choose a bank account for automatic balances",
    "Linked account is unavailable or uses another currency",
    "This bank account is already linked to a liability",
    "Bank balances already include payments; view the linked account activity",
    "Use at most eight decimal places",
    "Balances and currency cannot change after payments; record a payment instead",
    "Currency cannot change while linked to an asset",
    "Unlink this liability from its assets before archiving",
    "Principal exceeds the remaining balance",
    "Payment date precedes a recorded payment",
    "Valuation date precedes the current valuation",
    "Recorded values and currency cannot change; add a valuation instead",
    "Too many linked liabilities",
    "Linked record is unavailable or uses another currency",
    "Linked record is unavailable",
    "Record is unavailable",
    "Buy units before recording a sale",
    "Trade details must match the holding",
    "Trade date precedes a recorded trade",
    "Sale exceeds the units held",
    "Currency cannot change after contributions",
    "Balance date precedes the current balance",
    "Current snapshots must use today",
    "Record is unavailable or date precedes the current record",
    "Request key was already used with different data",
    "Too many updates; wait a minute and try again",
]);

export async function executeWealthCommand(
    userId: string,
    command: WealthCommand,
): Promise<WealthResult> {
    const db = await createSupabaseServiceClient();
    const { data, error } = await db
        .rpc("wealth_command", {
            p_user: userId,
            p_command: command as unknown as Json,
        })
        .abortSignal(AbortSignal.timeout(15_000));
    if (error) {
        if (error.code === "P0001" && safeDatabaseMessages.has(error.message))
            throw new WealthAccessError(
                error.message,
                error.message.startsWith("Too many") ? 429 : 409,
            );
        if (
            error.code === "23514" ||
            error.code === "23502" ||
            error.code === "22003"
        )
            throw new WealthAccessError(
                "Check the amounts and required fields",
                400,
            );
        reportWealthFailure("command", error.code);
        throw new WealthAccessError(
            "Your update could not be completed. Retry using the same request",
            503,
        );
    }
    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        data.success !== true ||
        typeof data.id !== "string"
    ) {
        reportWealthFailure("validate_command_response");
        throw new WealthAccessError(
            "The update result could not be verified. Retry using the same request",
            503,
        );
    }
    return { success: true, id: data.id };
}
