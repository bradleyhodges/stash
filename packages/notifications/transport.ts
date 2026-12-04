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

export interface DeliveryResult {
    status: "accepted" | "pending" | "failed" | "uncertain" | "cancelled";
    code?: string;
    provider?: string;
    retrySeconds?: number;
    expiredDevice?: boolean;
}
/** Convert a provider retry hint to seconds within the queue's supported interval. */
const retryDelay = (header: string | null): number => {
    const value = header?.trim() ?? "";
    const seconds = /^\d+(?:\.\d+)?$/.test(value)
        ? Number(value)
        : (Date.parse(value) - Date.now()) / 1000;

    return Number.isNaN(seconds)
        ? 60
        : Math.max(60, Math.min(86400, Math.ceil(seconds)));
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

/** Only fixed provider hosts are contacted; redirects are never followed. */
export async function deliver(
    input: DeliveryInput,
    signal: AbortSignal,
    deps?: TransportDependencies,
): Promise<DeliveryResult> {
    if (signal.aborted)
        return {
            status: "pending",
            code: "delivery_deferred",
            retrySeconds: 60,
        };
    const combined = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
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
            // The service worker renders a fixed preview from the destination.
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
                timeout: 10_000,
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
                `https://api.twilio.com/2010-04-01/Accounts/${app.twilioAccountSid}/Messages.json`,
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
        // Provider response bodies can contain addresses, message contents or secrets. Do not log them.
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
            // Web Push's error message may contain its entire provider response body.
            reportFailure(new Error(result.code), result, error.statusCode);

            return result;
        }

        // The request may have reached the provider. Blind retries could duplicate paid SMS.
        const result: DeliveryResult = {
            status: "uncertain",
            code: tlsErrorCause(error)
                ? "provider_tls_failed"
                : "delivery_response_missing",
        };
        reportFailure(error, result);

        return result;
    }
}
