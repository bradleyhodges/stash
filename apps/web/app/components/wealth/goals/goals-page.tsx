import { IconTarget } from "@tabler/icons-react";

import { GoalsController } from "@/app/components/wealth/goals/controller";
import { GoalDialog } from "@/app/components/wealth/goals/dialog";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "@/app/components/wealth/shared/help-callout";
import { Notice } from "@/app/components/wealth/shared/notice";
import { SectionTitle } from "@/app/components/wealth/shared/section";
import { TextLink } from "@/app/components/wealth/shared/text-link";
import { Workspace } from "@/app/components/wealth/shared/workspace";

export function GoalsPage() {
    return (
        <Workspace
            refined
            title="Savings goals"
            icon={<IconTarget aria-hidden="true" />}
            actions={<GoalDialog />}
        >
            <GoalsController
                savingsHeading={
                    <>
                        <SectionTitle>Room to save</SectionTitle>
                        <TextLink href="/budget">Review your budget</TextLink>
                    </>
                }
                listHeading={
                    <div className="flex items-center gap-1.5">
                        <SectionTitle>Your next milestones</SectionTitle>
                        <HelpCallout>
                            <HelpCalloutTrigger aria-label="About Your next milestones" />
                            <HelpCalloutContent>
                                <HelpCalloutHeader>
                                    <HelpCalloutTitle>
                                        Your next milestones
                                    </HelpCalloutTitle>
                                    <HelpCalloutClose />
                                </HelpCalloutHeader>
                                <HelpCalloutDescription>
                                    Saved amounts are the amounts you record for
                                    each goal. Target dates are reminders, not
                                    savings forecasts. These amounts are already
                                    part of your accounts and do not increase
                                    net worth.
                                </HelpCalloutDescription>
                            </HelpCalloutContent>
                        </HelpCallout>
                    </div>
                }
            >
                <Notice>
                    Goals earmark savings you already hold. They don't create
                    additional assets or move money between accounts.
                </Notice>
            </GoalsController>
        </Workspace>
    );
}
