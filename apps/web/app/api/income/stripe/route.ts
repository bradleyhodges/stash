import { createSupabaseServiceClient } from "@repo/database";
import {
    createStripeReader,
    StripeReadError,
} from "@repo/database/stripe/client";
import {
    decryptStripeKey,
    encryptStripeKey,
    isRestrictedKey,
    stripeEncryptionReady,
} from "@repo/database/stripe/credentials";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    readWealthJson,
    validWealthCsrf,
    validWealthOrigin,
    WealthAccessError,
} from "@/lib/wealth/security";
import { reportWealthFailure, requireWealthUser } from "@/lib/wealth/server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const commandSchema = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("connect"),
        key: z
            .string()
            .max(320)
            .refine(isRestrictedKey, "Use a restricted Stripe key")
            .optional(),
    }),
    z.strictObject({
        action: z.enum(["sync", "disconnect"]),
        connectionId: z.uuid(),
    }),
]);

/** Only explicit connection verification contacts Stripe; all ordinary portal reads use the cache. */
export async function POST(request: NextRequest) {
    try {
        const user = await requireWealthUser();
        if (
            !validWealthOrigin(request) ||
            !validWealthCsrf(
                request.cookies.get(CSRF_COOKIE_NAME)?.value,
                request.headers.get(PORTAL_CSRF_HEADER),
            )
        )
            throw new WealthAccessError("Reload the page and try again", 403);
        const parsed = commandSchema.safeParse(await readWealthJson(request));
        if (!parsed.success)
            throw new WealthAccessError(
                "Use a restricted Stripe key and a valid connection",
                400,
            );
        const db = await createSupabaseServiceClient();
        const command = parsed.data;
        if (command.action === "connect") {
            if (!stripeEncryptionReady())
                throw new WealthAccessError(
                    "The administrator must configure STASH_INTEGRATION_ENCRYPTION_KEY before connecting Stripe",
                    503,
                );
            const gate = await db
                .rpc("stripe_authorize_attempt", { p_user: user })
                .abortSignal(AbortSignal.timeout(10_000));
            if (gate.error)
                throw new WealthAccessError(
                    gate.error.code === "P0001"
                        ? "Too many connection attempts. Wait a minute and try again"
                        : "Connection verification is temporarily unavailable",
                    gate.error.code === "P0001" ? 429 : 503,
                );
            let key = command.key;
            if (!key) {
                const stored = await db
                    .from("user_preferences")
                    .select("stripe_api_key")
                    .eq("user", user)
                    .abortSignal(AbortSignal.timeout(10_000))
                    .maybeSingle();
                if (stored.error)
                    throw new WealthAccessError(
                        "Your saved key could not be loaded",
                        503,
                    );
                const value = stored.data?.stripe_api_key;
                if (!value)
                    throw new WealthAccessError(
                        "Enter your restricted Stripe key",
                        400,
                    );
                // Support keys entered directly into the existing preference field during setup.
                key = isRestrictedKey(value)
                    ? value
                    : decryptStripeKey(value, user);
            }
            const provider = createStripeReader(key);
            const signal = AbortSignal.any([
                request.signal,
                AbortSignal.timeout(25_000),
            ]);
            const account = await provider.account(signal);
            await provider.list(0, Math.floor(Date.now() / 1000), null, signal);
            const result = await db
                .rpc("stripe_connect", {
                    p_user: user,
                    p_account_id: account.id,
                    p_name: account.name,
                    p_livemode: account.livemode,
                    p_encrypted_key: encryptStripeKey(key, user),
                })
                .abortSignal(AbortSignal.timeout(10_000));
            if (result.error) {
                reportWealthFailure("stripe_connect", result.error.code);
                throw new WealthAccessError(
                    "Unable to save the connection. Please try again",
                    503,
                );
            }
        } else {
            const result = await db
                .rpc(
                    command.action === "sync"
                        ? "stripe_request_sync"
                        : "stripe_disconnect",
                    { p_user: user, p_connection: command.connectionId },
                )
                .abortSignal(AbortSignal.timeout(10_000));
            if (result.error)
                throw new WealthAccessError(
                    "The connection is unavailable or already being updated. Refresh and try again",
                    409,
                );
        }
        return NextResponse.json({ success: true }, { headers });
    } catch (error) {
        if (error instanceof WealthAccessError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers },
            );
        if (error instanceof StripeReadError)
            return NextResponse.json(
                {
                    error:
                        error.code === "stripe_permissions"
                            ? "Enable Accounts and Balance Transaction Sources read permissions on your restricted key"
                            : error.code === "stripe_credentials"
                              ? "Stripe did not accept this restricted key"
                              : error.code === "stripe_rate_limited"
                                ? "Stripe is busy. Wait a minute before trying again"
                                : "Stripe could not be reached or verified. Please try again shortly",
                },
                {
                    status: error.code === "stripe_rate_limited" ? 429 : 502,
                    headers,
                },
            );
        reportWealthFailure("stripe_request");
        return NextResponse.json(
            {
                error: "Unable to access the saved Stripe connection. Check the encryption configuration or replace its key",
            },
            { status: 503, headers },
        );
    }
}
