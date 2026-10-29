import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { NotificationsPage } from "@/app/components/settings/notifications/notifications-page";

export const metadata: Metadata = createMetadata({
    title: "Notification Settings",
});

export default function Page() {
    return <NotificationsPage />;
}
