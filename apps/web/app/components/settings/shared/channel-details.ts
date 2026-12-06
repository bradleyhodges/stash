import type { Channel } from "@repo/notifications/schemas";
import {
    IconBell,
    IconBrandDiscord,
    IconMail,
    IconMessage,
} from "@tabler/icons-react";

export const CHANNEL_DETAILS = {
    email: {
        title: "Email",
        icon: IconMail,
        description: "Thoughtful updates in your inbox.",
    },
    push: {
        title: "Web push",
        icon: IconBell,
        description: "Timely alerts on the browsers you choose.",
    },
    discord: {
        title: "Discord",
        icon: IconBrandDiscord,
        description: "Updates in your own private channel.",
    },
    sms: {
        title: "SMS",
        icon: IconMessage,
        description: "Short alerts sent through Twilio.",
    },
} satisfies Record<
    Channel,
    { title: string; icon: typeof IconMail; description: string }
>;
