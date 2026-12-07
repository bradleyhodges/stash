import type { ReactElement } from "react";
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
import { Workspace } from "../shared/workspace";
import { AddNewAccount } from "./connect";
import { AccountsContent } from "./content";
import { AccountsProvider } from "./provider";
import { AccountsRefresh } from "./refresh";

/** Static page chrome stays in the server tree; the provider receives rendered children. */
export const AccountsPage = (): ReactElement => {
    return (
        <AccountsProvider>
            <Workspace
                title="Accounts"
                description="The account activity and the latest observations from the bank, brokerage, and crypto accounts you have linked via Redbark and Stripe."
                actions={
                    <>
                        <AccountsRefresh />

                        <AddNewAccount />
                    </>
                }
            >
                <AccountsContent
                    sectionHeader={
                        <SectionHeader>
                            <div>
                                <div className="flex items-center gap-0.5">
                                    <SectionTitle>
                                        Connected accounts
                                    </SectionTitle>

                                    <HelpCallout>
                                        <HelpCalloutTrigger aria-label="About connected accounts" />

                                        <HelpCalloutContent>
                                            <HelpCalloutHeader>
                                                <HelpCalloutTitle>
                                                    Connected accounts
                                                </HelpCalloutTitle>

                                                <HelpCalloutClose />
                                            </HelpCalloutHeader>

                                            <HelpCalloutDescription>
                                                These are saved bank-feed
                                                observations. A recent
                                                observation does not guarantee
                                                the bank has no newer
                                                transactions. Loan and credit
                                                balances may be negative, as
                                                supplied by the feed.
                                            </HelpCalloutDescription>
                                        </HelpCalloutContent>
                                    </HelpCallout>
                                </div>
                            </div>
                        </SectionHeader>
                    }
                />
            </Workspace>
        </AccountsProvider>
    );
};
