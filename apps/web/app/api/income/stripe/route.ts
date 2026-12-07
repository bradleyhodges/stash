import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { user_preferencesInStash } from "@repo/database/drizzle/schema";
import { getInstanceConfig } from "@repo/database/instance-config";
import { DomainError } from "@repo/database/query";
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
import { createCredentialRecipients } from "@repo/shared/credential-recipients.ts";
import { fromPublicId, publicIdSchema } from "@repo/shared/records/identifiers";
import { credentialEnvelope } from "@repo/shared/recovery-key-transport.ts";
import { isSecureOrigin } from "@repo/shared/secure-origin.ts";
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

const PRIVATE_HEADERS = {
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
};

const CONNECT_PURPOSE = "stripe-connect";
const RECIPIENT_SOURCE_LIMIT = 4;
const STORED_KEY_TIMEOUT_MS = 10_000;
const PROVIDER_VERIFICATION_TIMEOUT_MS = 25_000;

const recipients = createCredentialRecipients({
    sourceLimit: RECIPIENT_SOURCE_LIMIT,
});

const stripeSecretSchema = z.strictObject({
    key: z
        .string()
        .max(320)
        .refine(isRestrictedKey, "Use a restricted Stripe key"),
});

const commandSchema = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("prepare-connect") }),
    z.strictObject({
        action: z.literal("connect"),
        sealedKey: credentialEnvelope.optional(),
    }),
    z.strictObject({
        action: z.enum(["sync", "disconnect"]),
        connectionId: publicIdSchema("connection"),
    }),
]);

/**
 * Issues sealed credential recipients, verifies explicit connections and handles local Stripe actions.
 *
 * @param request - The request carrying the action and browser-bound CSRF proof.
 *
 * @returns A recipient, command success or a private error.
 */
export const POST = async (request: NextRequest): Promise<NextResponse> => {
    try {
        const user = await requireWealthUser();

        // Check browser-bound proof before reading any Stripe command body
        const csrf = request.cookies.get(CSRF_COOKIE_NAME)?.value;
        if (
            !csrf ||
            !(await validConfiguredWealthOrigin(request)) ||
            !validWealthCsrf(csrf, request.headers.get(PORTAL_CSRF_HEADER))
        )
            throw new WealthAccessError("Reload the page and try again", 403);

        const parsed = commandSchema.safeParse(await readWealthJson(request));
        if (!parsed.success)
            throw new WealthAccessError(
                "Use a restricted Stripe key and a valid connection",
                400,
            );

        // Keep disconnect available even after an administrator disables Stripe
        const command = parsed.data;
        if (
            command.action !== "disconnect" &&
            !(await getInstanceConfig()).is_stripe_api_enabled
        )
            throw new WealthAccessError(
                "Stripe is disabled by the administrator",
                409,
            );

        if (
            command.action === "prepare-connect" ||
            command.action === "connect"
        ) {
            if (!stripeEncryptionReady())
                throw new WealthAccessError(
                    "The administrator must configure STASH_ENCRYPTION_KEY before connecting Stripe",
                    503,
                );

            // Bind the exchange to the current user and browser, and require a secure origin for new keys
            const owner = `${user}:${csrf}`;
            if (
                (command.action === "prepare-connect" || command.sealedKey) &&
                !isSecureOrigin(request.headers.get("origin") ?? "")
            )
                throw new WealthAccessError(
                    "Open Stash over HTTPS or on this computer to add a Stripe key",
                    403,
                );

            if (command.action === "prepare-connect") {
                const recipient = await recipients.issue(
                    owner,
                    CONNECT_PURPOSE,
                    request.signal,
                    user,
                );
                if (!recipient)
                    throw new WealthAccessError(
                        "Wait a minute before requesting another Stripe key exchange",
                        429,
                    );

                return NextResponse.json(recipient, {
                    headers: PRIVATE_HEADERS,
                });
            }

            let key: string | undefined;
            if (command.sealedKey) {
                // Consume the recipient only for the browser and owner that requested it
                const opened = await recipients.open(
                    owner,
                    CONNECT_PURPOSE,
                    command.sealedKey,
                );
                if (opened.status === "expired")
                    throw new WealthAccessError(
                        "The Stripe key exchange expired. Try again",
                        409,
                    );

                const secret = stripeSecretSchema.safeParse(
                    opened.status === "opened" ? opened.value : null,
                );
                if (!secret.success)
                    throw new WealthAccessError(
                        "Use a restricted Stripe key",
                        400,
                    );
                key = secret.data.key;
            }

            // Authorize the attempt before loading a saved key or contacting Stripe
            await authorizeStripeAttempt(user);
            if (!key) {
                let stored: { stripe_api_key: string | null } | null;
                try {
                    stored = await queryOne<{ stripe_api_key: string | null }>(
                        getDatabase(),
                        sql`select stripe_api_key from ${user_preferencesInStash} where "user" = ${user} limit 1`,
                        AbortSignal.timeout(STORED_KEY_TIMEOUT_MS),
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
                // Keep compatibility with restricted keys first entered in the setup preference field
                key = isRestrictedKey(value)
                    ? value
                    : decryptStripeKey(value, user);
            }

            // Verify account and transaction-read access before persisting the encrypted key
            const provider = createStripeReader(key, configuredFetch);
            const signal = AbortSignal.any([
                request.signal,
                AbortSignal.timeout(PROVIDER_VERIFICATION_TIMEOUT_MS),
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
            // Sync and disconnect operate on the owner's existing connection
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

        return NextResponse.json(
            { success: true },
            { headers: PRIVATE_HEADERS },
        );
    } catch (error) {
        if (error instanceof WealthAccessError || error instanceof DomainError)
            return NextResponse.json(
                { error: error.message },
                { status: error.status, headers: PRIVATE_HEADERS },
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
                    headers: PRIVATE_HEADERS,
                },
            );

        reportWealthFailure("stripe_request", error);

        return NextResponse.json(
            {
                error: "Unable to access the saved Stripe connection. Check the encryption configuration or replace its key",
            },
            { status: 503, headers: PRIVATE_HEADERS },
        );
    }
};
