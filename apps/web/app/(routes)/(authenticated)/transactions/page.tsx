import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { Suspense } from "react";

import { TransactionsPage } from "@/app/components/wealth/transactions/transactions-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Transactions",
});

export default function Page() {
    return (
        <Suspense fallback={<p className="p-8">Loading transactions…</p>}>
            <TransactionsPage />
        </Suspense>
    );
}
