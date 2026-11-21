import { JsonLdScript } from "next-seo";
import type { ReactElement } from "react";

import { organization, website } from "./shared";

export const SiteStructuredData = (): ReactElement => (
    <>
        <JsonLdScript
            data={organization}
            id="stash-organization"
            scriptKey="stash-organization"
        />
        <JsonLdScript
            data={website}
            id="stash-website"
            scriptKey="stash-website"
        />
    </>
);
