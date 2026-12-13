import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { type ReactElement, Suspense } from "react";
import { Workspace } from "@/app/components/wealth/shared/workspace";
import { TransactionsPage } from "@/app/components/wealth/transactions";

export const metadata: Metadata = createPrivateMetadata({
    title: "Transactions",
});

/** Keep the workspace on the server while the filters and insights follow the browser URL. */
const Page = (): ReactElement => (
    <Suspense fallback={<p className="p-8">Loading transactions…</p>}>
        <Workspace title="Transactions">
            <TransactionsPage />
        </Workspace>
    </Suspense>
);

export default Page;
