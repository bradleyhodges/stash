import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { OverviewPage } from "@/app/components/wealth/overview/overview-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Overview",
});

export default function Page() {
    return <OverviewPage />;
}
