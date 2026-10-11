import type { Channel } from "@repo/notifications/schemas";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { Workspace } from "../../wealth/shared/workspace";
import { channelDetails } from "../shared/channel-details";
import { SectionHeading } from "../shared/section-heading";
import { ApplicationContent } from "./application-content";
import type { ApplicationSections } from "./sections";

function heading(label: string, explanation: string) {
    return (
        <SectionHeader>
            <SectionHeading label={label} explanation={explanation}>
                {label}
            </SectionHeading>
        </SectionHeader>
    );
}
function providerHeading(channel: Channel, explanation: string) {
    const { title, icon: Icon } = channelDetails[channel];
    return (
        <SectionHeader>
            <SectionHeading label={title} explanation={explanation}>
                {title}
            </SectionHeading>
            <Icon className="size-5 text-kumo-subtle" />
        </SectionHeader>
    );
}

/** The authenticated route checks administrator access before rendering this shell. */
export function ApplicationPage() {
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
            "Scheduled every five minutes by the API application. Each run processes a bounded batch. Self-hosted installations must configure the authenticated scheduler.",
        ),
        deliveries: heading(
            "Recent deliveries",
            "Latest 50 attempts across the application. Message contents and recipients stay private.",
        ),
        audit: heading(
            "Settings activity",
            "Recent settings and role changes. Credentials are never written to this log.",
        ),
        accessDescription: (
            <div className="text-sm">
                <strong>Administrator access</strong>
                <p className="mt-1 text-kumo-subtle text-sm">
                    Provider settings apply to everyone. Each person chooses
                    their own channels and alerts.
                </p>
            </div>
        ),
    };
    return (
        <Workspace
            refined
            title="Application settings"
            actions={
                <TextLink href="/settings/notifications">
                    Your notifications
                </TextLink>
            }
        >
            <ApplicationContent sections={sections} />
        </Workspace>
    );
}
