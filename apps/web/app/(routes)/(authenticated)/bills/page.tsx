import { BillsView } from "@/app/components/wealth/bills-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Bills",
});

export default function Page() {
    return <BillsView />;
}
