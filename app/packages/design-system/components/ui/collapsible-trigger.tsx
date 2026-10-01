"use client";

import { Collapsible as CollapsiblePrimitive } from "radix-ui";

const CollapsibleTrigger = (
    props: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>,
) => (
    <CollapsiblePrimitive.CollapsibleTrigger
        data-slot="collapsible-trigger"
        {...props}
    />
);

export { CollapsibleTrigger };
