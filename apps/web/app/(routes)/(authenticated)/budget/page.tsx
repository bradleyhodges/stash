import { BudgetView } from "@/app/components/wealth/budget-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Budget",
});

export default function Page() {
    return <BudgetView />;
}
