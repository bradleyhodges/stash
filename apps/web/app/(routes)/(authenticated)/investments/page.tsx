import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { InvestmentsPage } from "@/app/components/wealth/investments/investments-page";

export const metadata: Metadata = createMetadata({
    title: "Investments",
});

export default function Page() {
    return <InvestmentsPage />;
}
