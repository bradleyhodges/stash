import type { ReactNode } from "react";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "./shared/help-callout";

/** Compatibility convenience for help with one title and explanation. */
export function InfoPopover({
    title,
    children,
}: {
    title: string;
    children: ReactNode;
}) {
    return (
        <HelpCallout>
            <HelpCalloutTrigger aria-label={`About ${title.toLowerCase()}`} />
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
