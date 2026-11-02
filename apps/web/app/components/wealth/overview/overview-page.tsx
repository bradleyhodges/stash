import { OverviewCashFlow } from "../cash-flow/overview-cash-flow";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import {
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../shared/section";
import { TextLink } from "../shared/text-link";
import { Workspace } from "../shared/workspace";
import { OverviewActions } from "./actions";
import { OverviewContent } from "./overview-content";
import { OverviewProvider } from "./overview-provider";

export function OverviewPage() {
    return (
        <OverviewProvider>
            <Workspace
                refined
                title="Your money, in view"
                description="A clear picture of what you own, what you owe, and where you’re heading."
                actions={<OverviewActions />}
            >
                <OverviewContent
                    netWorthHeader={
                        <SectionHeader>
                            <div>
                                <div className="flex items-center gap-0.5">
                                    <SectionTitle>
                                        Net worth over time
                                    </SectionTitle>
                                    <HelpCallout>
                                        <HelpCalloutTrigger aria-label="About net worth over time" />
                                        <HelpCalloutContent>
                                            <HelpCalloutHeader>
                                                <HelpCalloutTitle>
                                                    Net worth over time
                                                </HelpCalloutTitle>
                                                <HelpCalloutClose />
                                            </HelpCalloutHeader>
                                            <HelpCalloutDescription>
                                                The chart connects complete
                                                snapshots in your reporting
                                                currency on their actual dates.
                                                Periods end at your most recent
                                                complete snapshot. Changes
                                                reflect recorded values,
                                                including deposits and
                                                withdrawals; they are not
                                                investment returns.
                                            </HelpCalloutDescription>
                                        </HelpCalloutContent>
                                    </HelpCallout>
                                </div>
                                <SectionDescription>
                                    Your recorded history · reporting currency
                                </SectionDescription>
                            </div>
                            <TextLink href="/history">View history</TextLink>
                        </SectionHeader>
                    }
                    breakdownHeading={
                        <div className="flex items-center gap-0.5">
                            <SectionTitle>Behind your net worth</SectionTitle>
                            <HelpCallout>
                                <HelpCalloutTrigger aria-label="About your net-worth breakdown" />
                                <HelpCalloutContent>
                                    <HelpCalloutHeader>
                                        <HelpCalloutTitle>
                                            Behind your net worth
                                        </HelpCalloutTitle>
                                        <HelpCalloutClose />
                                    </HelpCalloutHeader>
                                    <HelpCalloutDescription>
                                        Assets and super make up what you own.
                                        Liabilities are subtracted to calculate
                                        net worth. These totals cover all
                                        records, not just the accounts shown
                                        below.
                                    </HelpCalloutDescription>
                                </HelpCalloutContent>
                            </HelpCallout>
                        </div>
                    }
                    accountsTitle={
                        <SectionTitle>Accounts at a glance</SectionTitle>
                    }
                    accountsAction={
                        <TextLink href="/accounts">All accounts</TextLink>
                    }
                    cashFlow={<OverviewCashFlow />}
                />
            </Workspace>
        </OverviewProvider>
    );
}
