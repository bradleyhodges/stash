import { NotificationError, requireAdmin } from "@repo/notifications/store";
import { notFound } from "next/navigation";
import { ApplicationSettings } from "@/app/components/notifications/admin-settings";
import { requireWealthUser } from "@/lib/wealth/server";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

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
    return <ApplicationSettings />;
}
