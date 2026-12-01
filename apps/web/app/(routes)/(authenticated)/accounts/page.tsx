import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { AccountsPage } from "@/app/components/wealth/accounts/accounts-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Accounts",
});

export default function Page() {
    return <AccountsPage />;
}
