import { AssetsView } from "@/app/components/wealth/assets-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Assets",
});

export default function Page() {
    return <AssetsView kind="other" />;
}
