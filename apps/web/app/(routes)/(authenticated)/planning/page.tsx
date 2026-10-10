import { PlanningView } from "@/app/components/wealth/planning-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Planning and Tax",
});


export default function PlanningPage() {
    return <PlanningView />;
}
