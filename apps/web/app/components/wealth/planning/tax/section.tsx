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
import { LotsSection } from "../lots/section";
import { TaxScenario } from "./scenario";
import { TaxSources } from "./sources";

export function TaxSection() {
    return (
        <TaxScenario
            headings={{
                inputs: (
                    <div
                        key="tax-inputs-heading"
                        className="flex items-center gap-0.5"
                    >
                        <SectionTitle>Salary &amp; tax</SectionTitle>
                        <HelpCallout>
                            <HelpCalloutTrigger aria-label="About salary &amp; tax" />
                            <HelpCalloutContent>
                                <HelpCalloutHeader>
                                    <HelpCalloutTitle>
                                        Salary &amp; tax
                                    </HelpCalloutTitle>
                                    <HelpCalloutClose />
                                </HelpCalloutHeader>
                                <HelpCalloutDescription>
                                    Annual liability estimate for an adult
                                    Australian resident. The monthly figure is
                                    an annual average, not a payslip withholding
                                    amount.
                                </HelpCalloutDescription>
                            </HelpCalloutContent>
                        </HelpCallout>
                    </div>
                ),
                assumptions: (
                    <div
                        key="tax-assumptions-heading"
                        className="flex items-center gap-0.5"
                    >
                        <SectionTitle>
                            Check the supported assumptions
                        </SectionTitle>
                    </div>
                ),
                results: (
                    <div
                        key="tax-results-heading"
                        className="flex items-center gap-0.5"
                    >
                        <SectionTitle>Where your earnings go</SectionTitle>
                    </div>
                ),
            }}
            assumptions={
                <Notice key="tax-assumptions">
                    Single, age 18–64, resident for the entire year, salary and
                    ordinary cash bonus only. No dependants, deductions, other
                    offsets, fringe benefits, foreign or investment income,
                    Medicare exemption or special super arrangements. Salary is
                    spread evenly across the year. Employer super is shown
                    before fund tax; super tax and deductions are outside this
                    estimate.
                </Notice>
            }
            sources={<TaxSources key="tax-sources" />}
            lots={<LotsSection key="tax-lots" />}
        />
    );
}
