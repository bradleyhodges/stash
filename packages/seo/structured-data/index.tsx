import { JsonLdScript } from "next-seo";
import type { ReactElement } from "react";
import { ORGANIZATION, WEBSITE } from "./shared";

export const SiteStructuredData = (): ReactElement => (
    <>
        <JsonLdScript
            data={ORGANIZATION}
            id="stash-organization"
            scriptKey="stash-organization"
        />

        <JsonLdScript
            data={WEBSITE}
            id="stash-website"
            scriptKey="stash-website"
        />
    </>
);
