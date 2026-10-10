import { RulesView } from "@/app/components/wealth/rules-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Matching Rules",
});

export default function Page() {
    return <RulesView />;
}
