import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { BudgetPage } from "@/app/components/wealth/budget/budget-page";

export const metadata: Metadata = createMetadata({ title: "Budget" });

export default function Page() {
    return <BudgetPage />;
}
