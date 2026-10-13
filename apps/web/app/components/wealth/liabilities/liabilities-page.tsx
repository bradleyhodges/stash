import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import { Notice } from "../shared/notice";
import { SectionHeader, SectionTitle } from "../shared/section";
import { TextLink } from "../shared/text-link";
import { Workspace } from "../shared/workspace";
import { AddLiability } from "./add-liability";
import { LiabilitiesContent } from "./liabilities-content";
import { LiabilitiesProvider } from "./liabilities-provider";

export function LiabilitiesPage() {
    return (
        <LiabilitiesProvider>
            <Workspace
                refined
                title="Liabilities"
                actions={
                    <>
                        <TextLink href="/planning">Explore repayments</TextLink>
                        <AddLiability />
                    </>
                }
            >
                <LiabilitiesContent
                    headers={{
                        liabilities: (
                            <SectionHeader>
                                <div className="flex items-center gap-0.5">
                                    <SectionTitle>
                                        Your loans and credit
                                    </SectionTitle>
                                    <HelpCallout>
                                        <HelpCalloutTrigger aria-label="About your loans and credit" />
                                        <HelpCalloutContent>
                                            <HelpCalloutHeader>
                                                <HelpCalloutTitle>
                                                    Your loans and credit
                                                </HelpCalloutTitle>
                                                <HelpCalloutClose />
                                            </HelpCalloutHeader>
                                            <HelpCalloutDescription>
                                                Follow the balance in your
                                                cached bank feed, or track
                                                repayments manually using your
                                                lender’s statement.
                                            </HelpCalloutDescription>
                                        </HelpCalloutContent>
                                    </HelpCallout>
                                </div>
                            </SectionHeader>
                        ),
                    }}
                    // notice={
                    //     <Notice>
                    //         A bank debit can include interest and fees. Stash
                    //         only reduces principal by the amount you confirm, so
                    //         payments don’t overstate how much debt you’ve
                    //         cleared.
                    //     </Notice>
                    // }
                />
            </Workspace>
        </LiabilitiesProvider>
    );
}
