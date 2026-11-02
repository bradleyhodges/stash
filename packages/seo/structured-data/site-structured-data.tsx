import { JsonLdScript } from "next-seo";
import type { ReactElement } from "react";

import { organization, website } from "./shared";

export const SiteStructuredData = (): ReactElement => (
    <>
        <JsonLdScript
            data={organization}
            id="ambulance-wa-organization"
            scriptKey="ambulance-wa-organization"
        />
        <JsonLdScript
            data={website}
            id="ambulance-wa-website"
            scriptKey="ambulance-wa-website"
        />
    </>
);
