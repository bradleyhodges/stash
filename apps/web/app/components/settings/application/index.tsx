import type { Channel } from "@repo/notifications/schemas";
import type { ReactElement } from "react";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { WorkspaceContainer } from "../../wealth/shared/workspace-container";
import { CHANNEL_DETAILS } from "../shared/channel-details";
import { SectionHeading } from "../shared/section-heading";
import { ApplicationContent } from "./content";
import type { ApplicationSections } from "./sections";

/** The authenticated route checks administrator access before rendering this shell. */
export const ApplicationPage = (): ReactElement => {
    const sections: ApplicationSections = {
        identity: heading(
            "Application identity",
            "The name and URL used in notification messages.",
        ),
        schedule: heading(
            "Monthly digest schedule",
            "A review of the previous calendar month, sent only to people who have opted in.",
        ),
        connections: (
            <Section>
                {heading(
                    "Connections and financial preferences",
                    "Bank accounts, Stripe credentials, transaction rules and planning assumptions belong to each person. Configure your own here.",
                )}

                <SectionContent>
                    <div className="flex flex-wrap gap-5 text-sm">
                        <TextLink href="/accounts">Bank connections</TextLink>

                        <TextLink href="/income">Income and Stripe</TextLink>

                        <TextLink href="/rules">Transaction rules</TextLink>

                        <TextLink href="/planning">Planning</TextLink>
                    </div>
                </SectionContent>
            </Section>
        ),
        providers: {
            email: providerHeading(
                "email",
                "Deliver alerts and the monthly digest through Resend.",
            ),
            push: providerHeading(
                "push",
                "Send encrypted browser notifications with VAPID.",
            ),
            discord: providerHeading(
                "discord",
                "Allow people to connect their own private Discord channel.",
            ),
            sms: providerHeading(
                "sms",
                "Send short text messages using your Twilio account.",
            ),
        },
        users: heading(
            "People and permissions",
            "Every admin request checks the current role in the database. Role changes take effect without signing out. Stash protects the last administrator from being demoted.",
        ),
        processing: heading(
            "Notification processing",
            "The server processes a bounded batch on each run. Manage its schedule and run history in Jobs.",
        ),
        deliveries: heading(
            "Recent deliveries",
            "Latest 50 attempts across the application. Message contents and recipients stay private.",
        ),
        audit: heading(
            "Settings activity",
            "Recent settings and role changes. Credentials are never written to this log.",
        ),
        accessDescription: "",
        // (
        //     <div className="text-sm">
        //         <strong>Administrator access</strong>
        //         <p className="mt-1 text-kumo-subtle text-sm">
        //             Provider settings apply to everyone. Each person chooses
        //             their own channels and alerts
        //         </p>
        //     </div>
        // ),
    };

    return (
        <>
            <WorkspaceContainer className="py-6 lg:py-12 lg:pb-12">
                <h1 className="flex items-center gap-2.5 text-2xl leading-tight font-bold tracking-tight">
                    Application settings
                </h1>
            </WorkspaceContainer>

            <ApplicationContent sections={sections} />
        </>
    );
};

const heading = (label: string, explanation: string): ReactElement => (
    <SectionHeader>
        <SectionHeading label={label} explanation={explanation}>
            {label}
        </SectionHeading>
    </SectionHeader>
);

/**
 * Pairs a notification provider's icon and label with its configuration guidance.
 *
 * @param channel - The provider channel to display.
 * @param explanation - The guidance shown below its title.
 */
const providerHeading = (
    channel: Channel,
    explanation: string,
): ReactElement => {
    const { title, icon: Icon } = CHANNEL_DETAILS[channel];

    return (
        <SectionHeader>
            <SectionHeading label={title} explanation={explanation}>
                {title}
            </SectionHeading>

            <Icon className="size-5 text-kumo-subtle" />
        </SectionHeader>
    );
};
