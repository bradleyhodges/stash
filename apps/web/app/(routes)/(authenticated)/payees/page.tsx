import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { PayeesPage } from "@/app/components/wealth/payees/payees-page";

export const metadata: Metadata = createMetadata({ title: "Payees" });
export default function Page() {
    return <PayeesPage />;
}
