import { Suspense } from "react";
import { TransactionsView } from "@/app/components/wealth/transactions-view";

export default function Page() {
    return (
        <Suspense fallback={<p className="p-8">Loading transactions…</p>}>
            <TransactionsView />
        </Suspense>
    );
}
