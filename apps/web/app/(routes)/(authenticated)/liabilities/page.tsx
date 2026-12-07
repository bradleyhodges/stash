import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { LiabilitiesPage } from "@/app/components/wealth/liabilities";

export const metadata: Metadata = createPrivateMetadata({
    title: "Liabilities",
});

export default function Page() {
    return <LiabilitiesPage />;
}
