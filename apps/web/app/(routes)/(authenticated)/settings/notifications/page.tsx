import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { NotificationsPage } from "@/app/components/settings/notifications";

export const metadata: Metadata = createPrivateMetadata({
    title: "Notification Settings",
});

export default function Page() {
    return <NotificationsPage />;
}
