import { LiabilitiesView } from "@/app/components/wealth/liabilities-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Liabilities",
});

export default function Page() {
    return <LiabilitiesView />;
}
