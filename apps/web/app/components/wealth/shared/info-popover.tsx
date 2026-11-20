import type { ReactNode } from "react";

import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "./help-callout";

/** Compatibility convenience for help with one title and explanation. */
export function InfoPopover({
    title,
    className,
    children,
}: {
    title: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <HelpCallout>
            <HelpCalloutTrigger
                className={className}
                aria-label={`About ${title.toLowerCase()}`}
            />

            <HelpCalloutContent>
                <HelpCalloutHeader>
                    <HelpCalloutTitle>{title}</HelpCalloutTitle>
                    <HelpCalloutClose />
                </HelpCalloutHeader>

                <HelpCalloutDescription>{children}</HelpCalloutDescription>
            </HelpCalloutContent>
        </HelpCallout>
    );
}
