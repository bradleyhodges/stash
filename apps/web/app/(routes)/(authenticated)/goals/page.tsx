import { GoalsView } from "@/app/components/wealth/goals-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Goals",
});

export default function Page() {
    return <GoalsView />;
}
