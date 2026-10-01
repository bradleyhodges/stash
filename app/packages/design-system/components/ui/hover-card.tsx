"use client";

import { HoverCard as HoverCardPrimitive } from "radix-ui";
import * as React from "react";
import { HoverCardContent } from "./hover-card-content";
import { HoverCardTrigger } from "./hover-card-trigger";

const HoverCard = (
    props: React.ComponentProps<typeof HoverCardPrimitive.Root>,
) => <HoverCardPrimitive.Root data-slot="hover-card" {...props} />;

export { HoverCard, HoverCardContent, HoverCardTrigger };
