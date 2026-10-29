import { NotificationError, requireAdmin } from "@repo/notifications/store";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ApplicationPage } from "@/app/components/settings/application/application-page";
import { requireWealthUser } from "@/lib/wealth/server";

export const metadata: Metadata = createMetadata({
    title: "Application Settings",
});

export default async function Page() {
    const id = await requireWealthUser();
    try {
        await requireAdmin(id);
    } catch (error) {
        if (error instanceof NotificationError && error.status === 403)
            notFound();
        throw error;
    }

    return <ApplicationPage />;
}
