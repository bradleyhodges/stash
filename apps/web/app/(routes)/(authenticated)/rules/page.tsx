import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { RulesPage } from "@/app/components/wealth/rules/rules-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Matching Rules",
});

export default function Page() {
    return <RulesPage />;
}
