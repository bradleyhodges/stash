import { Suspense } from "react";
import { TransactionsView } from "@/app/components/wealth/transactions-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Transactions",
});


export default function Page() {
    return (
        <Suspense fallback={<p className="p-8">Loading transactions…</p>}>
            <TransactionsView />
        </Suspense>
    );
}
