import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { SuperPage } from "@/app/components/wealth/super/super-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Superannuation",
});

export default function Page() {
    return <SuperPage />;
}
