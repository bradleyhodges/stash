import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { GoalsPage } from "@/app/components/wealth/goals/page";

export const metadata: Metadata = createMetadata({ title: "Goals" });

export default function Page() {
    return <GoalsPage />;
}
