import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { HistoryPage } from "@/app/components/wealth/history";

export const metadata: Metadata = createPrivateMetadata({
    title: "History",
});

export default function Page() {
    return <HistoryPage />;
}
