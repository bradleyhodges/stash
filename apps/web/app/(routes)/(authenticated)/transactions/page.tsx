import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { type ReactElement, Suspense } from "react";
import { Loading } from "@/app/components/loading";
import { Workspace } from "@/app/components/wealth/shared/workspace";
import { TransactionsPage } from "@/app/components/wealth/transactions";
import { FlowSummary } from "@/app/components/wealth/transactions/insights/summary";
import { TransactionsTable } from "@/app/components/wealth/transactions/table";

export const metadata: Metadata = createPrivateMetadata({
    title: "Transactions",
});

/** Keep the workspace on the server while the filters and insights follow the browser URL. */
const Page = (): ReactElement => (
    <Workspace title="Transactions">
        <Suspense
            fallback={
                <Loading label="Loading transactions…">
                    <div className="space-y-6">
                        <FlowSummary sample />

                        <TransactionsTable sample />
                    </div>
                </Loading>
            }
        >
            <TransactionsPage />
        </Suspense>
    </Workspace>
);

export default Page;
