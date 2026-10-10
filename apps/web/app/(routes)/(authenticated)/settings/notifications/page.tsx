import { UserNotificationSettings } from "@/app/components/notifications/user-settings";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Notification Settings",
});

export default function Page() {
    return <UserNotificationSettings />;
}
