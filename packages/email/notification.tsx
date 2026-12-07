import { render, toPlainText } from "@react-email/components";
import {
    NotificationEmail,
    type NotificationEmailProps,
} from "./templates/notification";

export type { NotificationEmailProps } from "./templates/notification";

const RESEND_EMAILS_URL = "https://api.resend.com/emails";

type NotificationContent = { html: string; text: string };

/**
 * Renders both email representations from the same React Email template.
 *
 * @param props - The message and optional monthly digest shown in the email.
 *
 * @returns HTML and the corresponding plain text for clients without HTML.
 */
export const renderNotification = async (
    props: NotificationEmailProps,
): Promise<NotificationContent> => {
    const html = await render(<NotificationEmail {...props} />);

    return { html, text: toPlainText(html) };
};

type SendNotificationEmailInput = {
    token: string;
    from: string;
    to: string;
    id: string;
    props: NotificationEmailProps;
    signal: AbortSignal;
};

/**
 * Submits a notification to Resend under the durable delivery ID.
 *
 * @param input - Credentials, address, delivery ID, message and cancellation signal.
 * @param request - The HTTP implementation used to reach Resend.
 *
 * @returns The response so the delivery worker can classify the provider outcome.
 */
export const sendNotificationEmail = async (
    input: SendNotificationEmailInput,
    request: typeof fetch = fetch,
): Promise<Response> => {
    const content = await renderNotification(input.props);

    // Keep the bearer token on the Resend endpoint and reuse the same delivery key across attempts
    return request(RESEND_EMAILS_URL, {
        method: "POST",
        redirect: "error",
        signal: input.signal,
        headers: {
            Authorization: `Bearer ${input.token}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `stash-${input.id}`,
        },
        body: JSON.stringify({
            from: input.from,
            to: [input.to],
            subject: input.props.title,
            ...content,
        }),
    });
};
