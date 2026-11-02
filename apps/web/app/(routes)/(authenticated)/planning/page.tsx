import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { PlanningPage } from "@/app/components/wealth/planning/planning-page";

export const metadata: Metadata = createMetadata({
    title: "Planning and Tax",
});

export default function Page() {
    return <PlanningPage />;
}
