import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { OverviewPage } from "@/app/components/wealth/overview";

export const metadata: Metadata = createPrivateMetadata({
    title: "Overview",
});

export default function Page() {
    return <OverviewPage />;
}
