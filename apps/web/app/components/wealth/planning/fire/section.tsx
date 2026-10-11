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
import { FireScenario } from "./scenario";

export function FireSection() {
    return (
        <FireScenario
            heading={
                <div key="fire-heading" className="flex items-center gap-0.5">
                    <SectionTitle>Financial independence</SectionTitle>
                    <HelpCallout>
                        <HelpCalloutTrigger aria-label="About financial independence" />
                        <HelpCalloutContent>
                            <HelpCalloutHeader>
                                <HelpCalloutTitle>
                                    Financial independence
                                </HelpCalloutTitle>
                                <HelpCalloutClose />
                            </HelpCalloutHeader>
                            <HelpCalloutDescription>
                                Project an accessible investment portfolio in
                                today's dollars. Your target is annual spending
                                divided by the chosen withdrawal rate.
                            </HelpCalloutDescription>
                        </HelpCalloutContent>
                    </HelpCallout>
                </div>
            }
            notice={
                <Notice key="fire-notice">
                    Real growth is (1 + nominal return) ÷ (1 + inflation) − 1.
                    Annual saving stays constant in today's dollars and is
                    invested at year-end. Super is never counted toward
                    accessible FIRE; access conditions and preservation ages are
                    not inferred. This model accumulates savings to the target
                    and does not simulate retirement withdrawals or market
                    volatility.
                </Notice>
            }
            footer={
                <p key="fire-footer" className="text-kumo-subtle text-sm">
                    Saving stores income, spending, ages and percentage
                    assumptions only. Manual portfolio and super amounts remain
                    a local scenario.
                </p>
            }
        />
    );
}
