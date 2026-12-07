import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { AssetsPage } from "@/app/components/wealth/assets";

export const metadata: Metadata = createPrivateMetadata({
    title: "Land and Property",
});

export default function Page() {
    return <AssetsPage kind="property" />;
}
