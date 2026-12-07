import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { InvestmentsPage } from "@/app/components/wealth/investments";

export const metadata: Metadata = createPrivateMetadata({
    title: "Investments",
});

export default function Page() {
    return <InvestmentsPage />;
}
