import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../../shared/help-callout";
import { Notice } from "../../shared/notice";
import { SectionTitle } from "../../shared/section";
import { LoanScenario } from "./scenario";

export function LoanSection() {
    return (
        <LoanScenario
            heading={
                <div key="loan-heading" className="flex items-center gap-0.5">
                    <SectionTitle>Loan payoff</SectionTitle>
                    <HelpCallout>
                        <HelpCalloutTrigger aria-label="About loan payoff" />
                        <HelpCalloutContent>
                            <HelpCalloutHeader>
                                <HelpCalloutTitle>Loan payoff</HelpCalloutTitle>
                                <HelpCalloutClose />
                            </HelpCalloutHeader>
                            <HelpCalloutDescription>
                                Model a fixed rate loan with monthly repayments,
                                and see the effect of an extra payment.
                            </HelpCalloutDescription>
                        </HelpCalloutContent>
                    </HelpCallout>
                </div>
            }
            assumptions={
                <Notice key="loan-assumptions">
                    Interest is the annual nominal rate divided by 12, rounded
                    to cents each month. Fees are charged before the
                    end-of-month payment; the last payment is reduced to the
                    amount owing. Daily interest, rate changes, offset accounts,
                    redraw and exit fees are outside this scenario.
                </Notice>
            }
        />
    );
}
