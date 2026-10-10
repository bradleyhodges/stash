import { AssetsView } from "@/app/components/wealth/assets-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Motor Vehicles",
});

export default function Page() {
    return <AssetsView kind="vehicle" />;
}
