import { HistoryView } from "@/app/components/wealth/history-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "History",
});

export default function Page() {
    return <HistoryView />;
}
