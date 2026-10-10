import { OverviewView } from "@/app/components/wealth/overview-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Overview",
});

export default function Page() {
    return <OverviewView />;
}
