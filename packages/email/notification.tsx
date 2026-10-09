import { render, toPlainText } from "@react-email/components";
import {
    NotificationEmail,
    type NotificationEmailProps,
} from "./templates/notification";

export type {
    DigestEmail,
    NotificationEmailProps,
} from "./templates/notification";

export async function renderNotification(props: NotificationEmailProps) {
    const html = await render(<NotificationEmail {...props} />);
    return { html, text: toPlainText(html) };
}
/** Use the existing Resend provider with an abortable request and a durable delivery key. */
export async function sendNotificationEmail(
    input: {
        token: string;
        from: string;
        to: string;
        id: string;
        props: NotificationEmailProps;
        signal: AbortSignal;
    },
    request: typeof fetch = fetch,
) {
    const content = await renderNotification(input.props);
    return request("https://api.resend.com/emails", {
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
}
