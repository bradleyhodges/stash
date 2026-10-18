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
                                    Explore income, contributions, deductions
                                    and annual tax for Australian residents,
                                    foreign residents and working holiday
                                    makers. Period totals are annual averages.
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
                        <SectionTitle>Calculation assumptions</SectionTitle>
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
                    Annual planning estimate in AUD for adults with the same
                    residency and family status throughout the year. Choose
                    eligibility and enter verified deductions, credits and
                    reportable benefits in the income settings. Period figures
                    are averages, not payroll withholding. Working holiday
                    makers eligible for resident treaty treatment should select
                    Australian resident. Part-year residency, termination
                    payments and special tax assessments need a separate
                    calculation.
                </Notice>
            }
            sources={<TaxSources key="tax-sources" />}
            lots={<LotsSection key="tax-lots" />}
        />
    );
}
