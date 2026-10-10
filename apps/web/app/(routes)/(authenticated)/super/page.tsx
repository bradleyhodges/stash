import { SuperView } from "@/app/components/wealth/super-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Superannuation",
});

export default function Page() {
    return <SuperView />;
}
