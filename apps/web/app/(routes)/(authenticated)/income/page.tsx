import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { IncomePage } from "@/app/components/income/income-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Income",
});

export default async function Page({
    searchParams,
}: {
    searchParams: Promise<{ section?: string }>;
}) {
    const { section } = await searchParams;
    const initialSection =
        section === "rental" ||
        section === "receipts" ||
        section === "rules" ||
        section === "stripe"
            ? section
            : "employment";

    return <IncomePage key={initialSection} initialSection={initialSection} />;
}
