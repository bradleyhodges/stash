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
import { Workspace } from "../shared/workspace";
import { SuperContent } from "./super-content";
import { SuperDialog } from "./super-dialog";

export function SuperPage() {
    return (
        <Workspace refined title="Superannuation" actions={<SuperDialog />}>
            <SuperContent
                headers={{
                    superAccounts: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>Your super accounts</SectionTitle>
                                <HelpCallout>
                                    <HelpCalloutTrigger aria-label="About your super accounts" />
                                    <HelpCalloutContent>
                                        <HelpCalloutHeader>
                                            <HelpCalloutTitle>
                                                Your super accounts
                                            </HelpCalloutTitle>
                                            <HelpCalloutClose />
                                        </HelpCalloutHeader>
                                        <HelpCalloutDescription>
                                            Use a current statement balance,
                                            including investment returns, fees
                                            and insurance.
                                        </HelpCalloutDescription>
                                    </HelpCalloutContent>
                                </HelpCallout>
                            </div>
                        </SectionHeader>
                    ),
                    superContributions: (
                        <SectionHeader>
                            <div className="flex items-center gap-0.5">
                                <SectionTitle>Contributions</SectionTitle>
                                <HelpCallout>
                                    <HelpCalloutTrigger aria-label="About contributions" />
                                    <HelpCalloutContent>
                                        <HelpCalloutHeader>
                                            <HelpCalloutTitle>
                                                Contributions
                                            </HelpCalloutTitle>
                                            <HelpCalloutClose />
                                        </HelpCalloutHeader>
                                        <HelpCalloutDescription>
                                            Employer, salary sacrifice and
                                            personal contributions are kept
                                            distinct.
                                        </HelpCalloutDescription>
                                    </HelpCalloutContent>
                                </HelpCallout>
                            </div>
                        </SectionHeader>
                    ),
                }}
                notice={
                    <Notice>
                        Your recorded fund balance is the source of truth for
                        net worth. Contribution history supports tracking; it is
                        not a substitute for the fund’s statement.
                    </Notice>
                }
            />
        </Workspace>
    );
}
