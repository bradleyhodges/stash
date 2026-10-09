import { IncomeView } from "@/app/components/income/income-view";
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
