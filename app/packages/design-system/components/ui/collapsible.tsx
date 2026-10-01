"use client";

import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { CollapsibleContent } from "./collapsible-content";
import { CollapsibleTrigger } from "./collapsible-trigger";

const Collapsible = (
    props: React.ComponentProps<typeof CollapsiblePrimitive.Root>,
) => <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />;

export { Collapsible, CollapsibleContent, CollapsibleTrigger };
