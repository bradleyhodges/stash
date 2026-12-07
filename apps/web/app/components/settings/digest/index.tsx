import { calendarParts, priorMonth } from "@repo/notifications/digest";
import type { ReactElement } from "react";
import { SectionHeader } from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { Workspace } from "../../wealth/shared/workspace";
import { SectionHeading } from "../shared/section-heading";
import { DigestPreview } from "./preview";

export const DigestPage = (): ReactElement => {
    const latest = priorMonth(
        calendarParts(new Date(), "Australia/Perth").date,
    ).slice(0, 7);

    return (
        <Workspace
            refined
            title="Your monthly digest"
            description="A preview with your saved data. Nothing is sent."
            actions={
                <TextLink href="/settings/notifications">
                    Notification preferences
                </TextLink>
            }
        >
            <DigestPreview
                latest={latest}
                heading={
                    <SectionHeader>
                        <SectionHeading
                            label="Preview a completed month"
                            explanation="The digest keeps the highlights short and links back to Stash for details. Only completed months can be previewed."
                        >
                            Preview a completed month
                        </SectionHeading>
                    </SectionHeader>
                }
            />
        </Workspace>
    );
};
