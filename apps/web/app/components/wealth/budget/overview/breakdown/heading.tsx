import type { JSX } from "react";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../../../shared/help-callout";
import { SectionTitle } from "../../../shared/section";

export const BreakdownHeading = (): JSX.Element => (
    <div key="breakdown-heading" className="flex items-center gap-1.5">
        <SectionTitle>Where the money goes</SectionTitle>

        <HelpCallout>
            <HelpCalloutTrigger aria-label="About Where the money goes" />

            <HelpCalloutContent>
                <HelpCalloutHeader>
                    <HelpCalloutTitle>Where the money goes</HelpCalloutTitle>

                    <HelpCalloutClose />
                </HelpCalloutHeader>

                <HelpCalloutDescription>
                    Monthly planned expenses and savings allocations. Income and
                    bank transfers are not counted as expenses. This shows
                    allocation, not actual transaction spending.
                </HelpCalloutDescription>
            </HelpCalloutContent>
        </HelpCallout>
    </div>
);
