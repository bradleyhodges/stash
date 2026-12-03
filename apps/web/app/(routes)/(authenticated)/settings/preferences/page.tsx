import { createPrivateMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";

import { PreferencesPage } from "@/app/components/settings/preferences/preferences-page";

export const metadata: Metadata = createPrivateMetadata({
    title: "Preferences",
});

export default function Page() {
    return <PreferencesPage />;
}
