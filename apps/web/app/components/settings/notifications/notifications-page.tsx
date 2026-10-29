import { SectionHeader } from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { Workspace } from "../../wealth/shared/workspace";
import { channelDetails } from "../shared/channel-details";
import { SectionHeading } from "../shared/section-heading";
import { NotificationsContent } from "./notifications-content";
import type { NotificationSections } from "./sections";

/** Render page chrome and explanations on the server around the versioned client form. */
export function NotificationsPage() {
    const sections: NotificationSections = {
        channels: {
            email: (
                <SectionHeading
                    label="Email"
                    explanation={channelDetails.email.description}
                >
                    Email
                </SectionHeading>
            ),
            push: (
                <SectionHeading
                    label="Web push"
                    explanation={channelDetails.push.description}
                >
                    Web push
                </SectionHeading>
            ),
            discord: (
                <SectionHeading
                    label="Discord"
                    explanation={channelDetails.discord.description}
                >
                    Discord
                </SectionHeading>
            ),
            sms: (
                <SectionHeading
                    label="SMS"
                    explanation={channelDetails.sms.description}
                >
                    SMS
                </SectionHeading>
            ),
        },
        timing: (
            <SectionHeader>
                <SectionHeading
                    label="Timing and amounts"
                    explanation="Bank reporting dates and digest month boundaries use Australia/Perth, consistent with Income. The delivery hour uses your time zone."
                >
                    Timing and amounts
                </SectionHeading>
            </SectionHeader>
        ),
        history: (
            <SectionHeader>
                <SectionHeading
                    label="Delivery history"
                    explanation="Recent attempts. Accepted means the provider received the request; it does not confirm that you read or received the message."
                >
                    Delivery history
                </SectionHeading>
            </SectionHeader>
        ),
        digestPreview: (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-line bg-kumo-tint/30 p-4 text-sm">
                <div>
                    <strong>Your monthly perspective</strong>
                    <p className="mt-1 text-sm text-kumo-subtle">
                        See the email with your cached data before opting in.
                        Previewing sends nothing.
                    </p>
                </div>
                <TextLink href="/settings/notifications/digest">
                    Preview monthly digest
                </TextLink>
            </div>
        ),
    };

    return (
        <Workspace
            refined
            title="Notifications"
            actions={
                <TextLink href="/settings/preferences">Preferences</TextLink>
            }
        >
            <NotificationsContent sections={sections} />
        </Workspace>
    );
}
