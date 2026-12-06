import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../shared/help-callout";
import { SectionDescription, SectionTitle } from "../shared/section";

export function BudgetSavingsHeading() {
    return (
        <div key="savings-heading">
            <div className="flex items-center gap-1.5">
                <SectionTitle>Give your savings a job</SectionTitle>
                <HelpCallout>
                    <HelpCalloutTrigger aria-label="About Give your savings a job" />
                    <HelpCalloutContent>
                        <HelpCalloutHeader>
                            <HelpCalloutTitle>
                                Give your savings a job
                            </HelpCalloutTitle>
                            <HelpCalloutClose />
                        </HelpCalloutHeader>
                        <HelpCalloutDescription>
                            Savings allocations reduce left to allocate, but are
                            not spending. They appear in your payday transfer
                            plan. Multiple goals can use one account without
                            each claiming its entire balance.
                        </HelpCalloutDescription>
                    </HelpCalloutContent>
                </HelpCallout>
            </div>
            <SectionDescription>
                Reserve money for the things you're working towards.
            </SectionDescription>
        </div>
    );
}
