import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { SuperPage } from "@/app/components/wealth/super/super-page";

export const metadata: Metadata = createMetadata({
    title: "Superannuation",
});

export default function Page() {
    return <SuperPage />;
}
