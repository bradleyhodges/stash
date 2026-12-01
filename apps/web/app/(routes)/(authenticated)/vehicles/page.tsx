import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { AssetsPage } from "@/app/components/wealth/assets/assets-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Motor Vehicles",
});

export default function Page() {
    return <AssetsPage kind="vehicle" />;
}
