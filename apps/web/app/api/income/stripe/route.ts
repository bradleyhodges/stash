import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { user_preferencesInStash } from "@repo/database/drizzle/schema";
import { getInstanceConfig } from "@repo/database/instance-config";
import { DomainError } from "@repo/database/query";
import {
    fromPublicId,
    publicIdSchema,
} from "@repo/database/records/identifiers";
import {
    createStripeReader,
    StripeReadError,
} from "@repo/database/stripe/client";
import {
    authorizeStripeAttempt,
    connectStripe,
    disconnectStripe,
    requestStripeSync,
} from "@repo/database/stripe/connections";
import {
    decryptStripeKey,
    encryptStripeKey,
    isRestrictedKey,
    stripeEncryptionReady,
} from "@repo/database/stripe/credentials";
import { configuredFetch } from "@repo/network";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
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
        connectionId: publicIdSchema("connection"),
    }),
]);

/** Only explicit connection verification contacts Stripe; all ordinary portal reads use the cache. */
export async function POST(request: NextRequest) {
    try {
        const user = await requireWealthUser();
        if (
            !(await validConfiguredWealthOrigin(request)) ||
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
        const command = parsed.data;
        if (
            command.action !== "disconnect" &&
            !(await getInstanceConfig()).is_stripe_api_enabled
        )
            throw new WealthAccessError(
                "Stripe is disabled by the administrator",
                409,
            );
        if (command.action === "connect") {
            if (!stripeEncryptionReady())
                throw new WealthAccessError(
                    "The administrator must configure STASH_ENCRYPTION_KEY before connecting Stripe",
                    503,
                );
            await authorizeStripeAttempt(user);
            let key = command.key;
            if (!key) {
                let stored: { stripe_api_key: string | null } | null;
                try {
                    stored = await queryOne<{ stripe_api_key: string | null }>(
                        getDatabase(),
                        sql`select stripe_api_key from ${user_preferencesInStash} where "user" = ${user} limit 1`,
                        AbortSignal.timeout(10_000),
                    );
                } catch {
                    throw new WealthAccessError(
                        "Your saved key could not be loaded",
                        503,
                    );
                }
                const value = stored?.stripe_api_key;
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
            const provider = createStripeReader(key, configuredFetch);
            const signal = AbortSignal.any([
                request.signal,
                AbortSignal.timeout(25_000),
            ]);
            const account = await provider.account(signal);
            await provider.list(0, Math.floor(Date.now() / 1000), null, signal);
            await connectStripe(user, {
                accountId: account.id,
                name: account.name,
                livemode: account.livemode,
                encryptedKey: encryptStripeKey(key, user),
            });
        } else {
            if (command.action === "sync")
                await requestStripeSync(
                    user,
                    fromPublicId("connection", command.connectionId),
                );
            else
                await disconnectStripe(
                    user,
                    fromPublicId("connection", command.connectionId),
                );
        }

        return NextResponse.json({ success: true }, { headers });
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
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
        reportWealthFailure("stripe_request", error);

        return NextResponse.json(
            {
                error: "Unable to access the saved Stripe connection. Check the encryption configuration or replace its key",
            },
            { status: 503, headers },
        );
    }
}
