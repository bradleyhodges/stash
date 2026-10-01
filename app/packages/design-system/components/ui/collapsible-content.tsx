"use client";

import { Collapsible as CollapsiblePrimitive } from "radix-ui";

const CollapsibleContent = (
    props: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>,
) => (
    <CollapsiblePrimitive.CollapsibleContent
        data-slot="collapsible-content"
        {...props}
    />
);

export { CollapsibleContent };
