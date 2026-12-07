import "server-only";

import { sendNotificationEmail } from "@repo/email/notification";
import { configuredFetch, withConfiguredHttpsAgent } from "@repo/network";
import { tlsErrorCause } from "@repo/network/tls";
import webpush from "web-push";
import { z } from "zod/v4";
import { emailProps, type Payload } from "./message";
import {
    type NotificationFailureReporter,
    reportNotificationFailure,
} from "./reporting";
import {
    type ApplicationSettings,
    type Channel,
    discordUrl,
    settingsSchema,
    subscriptionSchema,
} from "./schemas";

const MINIMUM_RETRY_SECONDS = 60;

const MAXIMUM_RETRY_SECONDS = 86_400;

const REQUEST_TIMEOUT_MS = 12_000;

const PUSH_TIMEOUT_MS = 10_000;

const TWILIO_ACCOUNTS_URL = "https://api.twilio.com/2010-04-01/Accounts";

export interface DeliveryResult {
    status: "accepted" | "pending" | "failed" | "uncertain" | "cancelled";
    code?: string;
    provider?: string;
    retrySeconds?: number;
    expiredDevice?: boolean;
}

export interface DeliveryInput {
    id: string;
    attempt?: number;
    channel: Channel;
    app: ApplicationSettings;
    payload: Payload;
    recipient: string;
    credential: string;
    pushPrivateKey?: string;
}

export interface TransportDependencies {
    request: typeof fetch;
    push: typeof webpush.sendNotification;
    reportFailure?: NotificationFailureReporter;
}

/**
 * Sends the notification through its configured provider without following redirects.
 *
 * @param input - The validated queue message, destination and credentials.
 * @param signal - The worker's cancellation boundary.
 * @param deps - Optional transport and logging dependencies for isolated tests.
 *
 * @returns The outcome needed to update the queue and any expired push device.
 */
export const deliver = async (
    input: DeliveryInput,
    signal: AbortSignal,
    deps?: TransportDependencies,
): Promise<DeliveryResult> => {
    if (signal.aborted)
        return {
            status: "pending",
            code: "delivery_deferred",
            retrySeconds: MINIMUM_RETRY_SECONDS,
        };

    // Keep provider work inside the worker's cancellation boundary and request budget
    const combined = AbortSignal.any([
        signal,
        AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    ]);
    const request = deps?.request ?? configuredFetch;
    const { app, payload } = input;

    /** Provider errors must not carry destinations, message content or credentials into logs. */
    const reportFailure = (
        error: unknown,
        result: DeliveryResult,
        providerStatus?: number,
    ): void => {
        reportNotificationFailure(
            error,
            {
                stage: "transport",
                deliveryId: input.id,
                channel: input.channel,
                attempt: input.attempt ?? 1,
                outcome: result.status,
                retrySeconds: result.retrySeconds,
                retryScheduled:
                    result.status === "pending" && (input.attempt ?? 1) < 4,
                providerStatus,
            },
            [
                input.recipient,
                input.credential,
                input.pushPrivateKey ?? "",
                payload.title,
                payload.body,
                payload.path,
                ...Object.values(app).filter(
                    (value): value is string => typeof value === "string",
                ),
            ],
            deps?.reportFailure,
        );
    };

    let response: Response;

    try {
        if (input.channel === "push") {
            const subscription = subscriptionSchema.parse(
                JSON.parse(input.recipient),
            );

            // The service worker renders a fixed preview from the destination
            const body = JSON.stringify({
                title: app.title,
                path: payload.path,
                tag: input.id,
            });
            const options: webpush.RequestOptions = {
                vapidDetails: {
                    subject: app.vapidSubject,
                    publicKey: app.vapidPublicKey,
                    privateKey: input.pushPrivateKey ?? "",
                },
                timeout: PUSH_TIMEOUT_MS,
                TTL: 3600,
                urgency: "normal",
                topic: input.id.replaceAll("-", "").slice(0, 32),
            };

            if (deps) await deps.push(subscription, body, options);
            else
                await withConfiguredHttpsAgent(
                    ({ agent, timeout }) =>
                        webpush.sendNotification(subscription, body, {
                            ...options,
                            agent,
                            timeout,
                        }),
                    combined,
                );

            return { status: "accepted" };
        }

        if (input.channel === "email") {
            const recipient = z.email().safeParse(input.recipient);
            if (!recipient.success)
                return { status: "failed", code: "email_address_missing" };

            response = await sendNotificationEmail(
                {
                    token: input.credential,
                    from: app.emailFrom,
                    to: recipient.data,
                    id: input.id,
                    props: emailProps(app, payload),
                    signal: combined,
                },
                request,
            );
        } else if (input.channel === "discord") {
            const discord = settingsSchema.parse(app);
            const url = new URL(discordUrl.parse(input.recipient));
            url.searchParams.set("wait", "true");
            if (discord.discordThreadId)
                url.searchParams.set("thread_id", discord.discordThreadId);

            // Disable parsing of mentions in message text and allow only the configured role
            const role = discord.discordUseMentions
                ? discord.discordRoleId
                : "";
            response = await request(url.href, {
                method: "POST",
                redirect: "error",
                signal: combined,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    username: discord.discordUsername || app.title,
                    ...(discord.discordAvatarUrl
                        ? { avatar_url: discord.discordAvatarUrl }
                        : {}),
                    content:
                        `${role ? `<@&${role}>\n` : ""}${payload.title}\n${payload.body}\n${new URL(payload.path, app.applicationUrl).href}`.slice(
                            0,
                            2000,
                        ),
                    allowed_mentions: role
                        ? { parse: [], roles: [role] }
                        : { parse: [] },
                }),
            });
        } else {
            if (!/^\+[1-9]\d{7,14}$/.test(input.recipient))
                return { status: "failed", code: "phone_number_missing" };

            response = await request(
                `${TWILIO_ACCOUNTS_URL}/${app.twilioAccountSid}/Messages.json`,
                {
                    method: "POST",
                    redirect: "error",
                    signal: combined,
                    headers: {
                        Authorization: `Basic ${Buffer.from(`${app.twilioAccountSid}:${input.credential}`).toString("base64")}`,
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    body: new URLSearchParams({
                        To: input.recipient,
                        From: app.twilioFrom,
                        Body: `Stash: ${payload.body} ${new URL(payload.path, app.applicationUrl).href}`,
                        ValidityPeriod: "3600",
                    }),
                },
            );
        }

        const result = responseResult(
            response.status,
            response.headers.get("retry-after"),
        );
        if (result.status !== "accepted")
            reportFailure(new Error(result.code), result, response.status);

        // Discard provider bodies without reading private addresses, content or secrets
        await response.body?.cancel();

        return result;
    } catch (error) {
        if (error instanceof z.ZodError || error instanceof SyntaxError) {
            const result: DeliveryResult = {
                status: "failed",
                code: "destination_invalid",
            };
            reportFailure(error, result);

            return result;
        }

        if (
            input.channel === "push" &&
            typeof error === "object" &&
            error !== null &&
            "statusCode" in error &&
            typeof error.statusCode === "number"
        ) {
            if (error.statusCode === 404 || error.statusCode === 410)
                return {
                    status: "cancelled",
                    code: "device_expired",
                    expiredDevice: true,
                };

            const result = responseResult(error.statusCode);

            // Web Push errors can embed the entire provider response body
            reportFailure(new Error(result.code), result, error.statusCode);

            return result;
        }

        // Mark an unanswered request uncertain because another attempt could duplicate a paid SMS
        const result: DeliveryResult = {
            status: "uncertain",
            code: tlsErrorCause(error)
                ? "provider_tls_failed"
                : "delivery_response_missing",
        };
        reportFailure(error, result);

        return result;
    }
};

/** Classify provider responses without retrying a request that may have succeeded. */
export const responseResult = (
    status: number,
    retryAfter: string | null = null,
): DeliveryResult => {
    if (status >= 200 && status < 300) return { status: "accepted" };

    if (status === 429)
        return {
            status: "pending",
            code: "provider_rate_limited",
            retrySeconds: retryDelay(retryAfter),
        };

    if (status >= 500)
        return { status: "uncertain", code: "provider_response_uncertain" };

    return {
        status: "failed",
        code:
            status === 401 || status === 403
                ? "provider_credentials_rejected"
                : "provider_request_rejected",
    };
};

/** Bounds an HTTP Retry-After delay to the interval supported by the queue. */
const retryDelay = (header: string | null): number => {
    // Providers can report delta seconds or an absolute HTTP date
    const value = header?.trim() ?? "";
    const seconds = /^\d+(?:\.\d+)?$/.test(value)
        ? Number(value)
        : (Date.parse(value) - Date.now()) / 1000;

    return Number.isNaN(seconds)
        ? MINIMUM_RETRY_SECONDS
        : Math.max(
              MINIMUM_RETRY_SECONDS,
              Math.min(MAXIMUM_RETRY_SECONDS, Math.ceil(seconds)),
          );
};
