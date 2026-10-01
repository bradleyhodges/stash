"use client";

import { HoverCard as HoverCardPrimitive } from "radix-ui";
import * as React from "react";

const HoverCardTrigger = (
    props: React.ComponentProps<typeof HoverCardPrimitive.Trigger>,
) => <HoverCardPrimitive.Trigger data-slot="hover-card-trigger" {...props} />;

export { HoverCardTrigger };
