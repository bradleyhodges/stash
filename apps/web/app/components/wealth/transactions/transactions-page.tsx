import { CashFlowHeader } from "../cash-flow/section-header";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import { SectionHeader, SectionTitle } from "../shared/section";
import { TextLink } from "../shared/text-link";
import { Workspace } from "../shared/workspace";
import { TransactionsContent } from "./transactions-content";

export function TransactionsPage() {
    return (
        <Workspace
            refined
            title="Transactions"
            actions={<TextLink href="/rules">Manage rules</TextLink>}
        >
            <TransactionsContent
                filterHeader={
                    <SectionHeader>
                        <div>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>
                                    Explore your activity
                                </SectionTitle>
                                <HelpCallout>
                                    <HelpCalloutTrigger aria-label="About exploring your activity" />
                                    <HelpCalloutContent>
                                        <HelpCalloutHeader>
                                            <HelpCalloutTitle>
                                                Explore your activity
                                            </HelpCalloutTitle>
                                            <HelpCalloutClose />
                                        </HelpCalloutHeader>
                                        <HelpCalloutDescription>
                                            Search all saved bank-feed history,
                                            or narrow it by accounts, categories
                                            and dates. Choose dates to see
                                            cash-flow charts for that period.
                                            Reviewing a category changes how
                                            Stash organises it; it does not
                                            change the bank record or move
                                            money.
                                        </HelpCalloutDescription>
                                    </HelpCalloutContent>
                                </HelpCallout>
                            </div>
                        </div>
                    </SectionHeader>
                }
                insightsHeader={
                    <CashFlowHeader
                        title="Cash flow at a glance"
                        description="The full applied period · independent of the table page"
                    />
                }
            />
        </Workspace>
    );
}
