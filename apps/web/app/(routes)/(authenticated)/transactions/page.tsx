import { Spinner } from "@repo/design-system/components/spinner";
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
    <Suspense
        fallback={
            <p
                className="flex min-h-64 w-full flex-col items-center justify-center gap-3 p-8"
                role="status"
            >
                <Spinner className="size-4 text-primary" />
                <span className="text-sm font-medium text-kumo-subtle">
                    Loading transactions…
                </span>
            </p>
        }
    >
        <Workspace title="Transactions">
            <TransactionsPage />
        </Workspace>
    </Suspense>
);

export default Page;
