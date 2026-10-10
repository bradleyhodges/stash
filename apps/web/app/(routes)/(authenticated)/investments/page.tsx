import { InvestmentsView } from "@/app/components/wealth/investments-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Investments",
});

export default function Page() {
    return <InvestmentsView />;
}
