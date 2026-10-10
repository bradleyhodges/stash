import { AccountsView } from "@/app/components/wealth/accounts-view";
import type { Metadata } from "next";
import { createMetadata } from "@repo/seo/metadata";

export const metadata: Metadata = createMetadata({
    title: "Accounts",
});

export default function Page() {
    return <AccountsView />;
}
