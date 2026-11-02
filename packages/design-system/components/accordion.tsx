"use client";
import type * as React from "react";

import { cn } from "../lib/utils";
import {
    AccordionContent as BaseAccordionContent,
    AccordionTrigger as BaseAccordionTrigger,
} from "./ui/accordion";

export { Accordion, AccordionItem } from "./ui/accordion";

export function AccordionTrigger({
    className,
    ...props
}: React.ComponentProps<typeof BaseAccordionTrigger>) {
    return (
        <BaseAccordionTrigger
            className={cn(
                "*:data-[slot=accordion-trigger-icon]:transition-transform *:data-[slot=accordion-trigger-icon]:duration-200 aria-expanded:*:data-[slot=accordion-trigger-icon]:rotate-180 motion-reduce:*:data-[slot=accordion-trigger-icon]:transition-none [&>[data-slot=accordion-trigger-icon]:last-child]:hidden [&>[data-slot=accordion-trigger-icon]:not(:last-child)]:block",
                className,
            )}
            {...props}
        />
    );
}

export function AccordionContent({
    style,
    ...props
}: React.ComponentProps<typeof BaseAccordionContent>) {
    // The application's existing accordion keyframes still read the Radix variable.
    const heightAlias = {
        "--radix-accordion-content-height": "var(--accordion-panel-height)",
    } as React.CSSProperties;

    return (
        <BaseAccordionContent
            style={
                typeof style === "function"
                    ? (state) => ({ ...heightAlias, ...style(state) })
                    : { ...heightAlias, ...style }
            }
            {...props}
        />
    );
}
