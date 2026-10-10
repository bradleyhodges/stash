import { IncomeView } from "@/app/components/income/income-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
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
    return <IncomeView key={initialSection} initialSection={initialSection} />;
}
