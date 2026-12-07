import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { AccountsPage } from "@/app/components/wealth/accounts";

export const metadata: Metadata = createPrivateMetadata({
    title: "Accounts",
});

export default function Page() {
    return <AccountsPage />;
}
