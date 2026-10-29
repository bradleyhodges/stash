import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { LiabilitiesPage } from "@/app/components/wealth/liabilities/liabilities-page";

export const metadata: Metadata = createMetadata({
    title: "Liabilities",
});

export default function Page() {
    return <LiabilitiesPage />;
}
