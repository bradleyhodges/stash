import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";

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
import { LotsScenario } from "./scenario";

/** Local scenarios never use a paginated account list as complete tax history. */
export function LotsSection() {
    return (
        <Collapsible className="border-t border-kumo-line pt-5">
            <CollapsibleTrigger className="min-h-10 w-full cursor-pointer text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary">
                Explore realised gains with a FIFO scenario
            </CollapsibleTrigger>
            <CollapsibleContent keepMounted>
                <LotsScenario
                    headings={{
                        trades: (
                            <div
                                key="lots-trades-heading"
                                className="flex items-center gap-0.5"
                            >
                                <SectionTitle>Scenario trades</SectionTitle>
                                <HelpCallout>
                                    <HelpCalloutTrigger aria-label="About scenario trades" />
                                    <HelpCalloutContent>
                                        <HelpCalloutHeader>
                                            <HelpCalloutTitle>
                                                Scenario trades
                                            </HelpCalloutTitle>
                                            <HelpCalloutClose />
                                        </HelpCalloutHeader>
                                        <HelpCalloutDescription>
                                            Values are local to this page and
                                            are not saved as investment
                                            transactions.
                                        </HelpCalloutDescription>
                                    </HelpCalloutContent>
                                </HelpCallout>
                            </div>
                        ),
                        results: (
                            <div
                                key="lots-results-heading"
                                className="flex items-center gap-0.5"
                            >
                                <SectionTitle>
                                    Matched disposal lots
                                </SectionTitle>
                            </div>
                        ),
                    }}
                    intro={
                        <Notice key="lots-intro">
                            Enter the complete trade sequence for one investment
                            in the scenario currency. This local scenario does
                            not read your account history. Purchase brokerage
                            enters cost base; sale brokerage reduces proceeds.
                            Trades on the same day follow the order entered.
                            Corporate actions, transfers, cost-base adjustments
                            and pre-22 September 1999 acquisitions are
                            unsupported.
                        </Notice>
                    }
                    footer={
                        <p
                            key="lots-footer"
                            className="text-sm leading-6 text-kumo-subtle"
                        >
                            FIFO is a scenario choice, not the only tax lot
                            selection method. Gains are before any capital loss
                            offsets or discount and are not taxable capital
                            gains. Confirm the tax year and all adjustments with
                            your records.{" "}
                            <a
                                href="https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/calculating-your-cgt/cgt-discount"
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary underline-offset-4 hover:underline dark:text-blue-300"
                            >
                                ATO: CGT discount and holding periods
                            </a>
                            .
                        </p>
                    }
                />
            </CollapsibleContent>
        </Collapsible>
    );
}
