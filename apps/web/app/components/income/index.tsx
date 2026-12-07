import type { ReactElement } from "react";
import { InfoPopover } from "../wealth/shared/info-popover";
import { SectionTitle } from "../wealth/shared/section";
import { Workspace } from "../wealth/shared/workspace";
import { IncomeContent } from "./content";
import type { IncomeSection } from "./sections";

/** Keep page and section copy in the server tree while the active tab owns its query. */
export const IncomePage = ({
    initialSection,
}: {
    initialSection: IncomeSection;
}): ReactElement => {
    return (
        <Workspace refined title="Income">
            <IncomeContent
                initialSection={initialSection}
                headings={{
                    employment: (
                        <div className="flex items-center gap-0.5">
                            <SectionTitle>Your employment</SectionTitle>

                            <InfoPopover title="Your employment">
                                Add one record for each job. Enter gross annual
                                base pay and, if known, the net amount received
                                per pay cycle. Matching rules link actual bank
                                deposits to that employer.
                            </InfoPopover>
                        </div>
                    ),
                    rental: (
                        <div className="flex items-center gap-0.5">
                            <SectionTitle>Rental income</SectionTitle>

                            <InfoPopover title="Rental income">
                                Link rental agreements to the properties you
                                track in Stash.
                            </InfoPopover>
                        </div>
                    ),
                    rules: (
                        <div className="flex items-center gap-0.5">
                            <SectionTitle>Automatic attribution</SectionTitle>

                            <InfoPopover title="Automatic attribution">
                                Match salary and rent using a description,
                                Stripe customer ID or metadata. Manual tags
                                always take precedence.
                            </InfoPopover>
                        </div>
                    ),
                    receipts: (
                        <div className="flex items-center gap-0.5">
                            <SectionTitle>Received payments</SectionTitle>

                            <InfoPopover title="Received payments">
                                Bank and Stripe totals are separate so a Stripe
                                payment and its bank payout are not counted
                                twice. Net receipts include fees and reversals.
                                These totals cover every receipt in the date
                                range, including amounts not yet attributed to
                                income.
                            </InfoPopover>
                        </div>
                    ),
                    stripe: (
                        <div className="flex items-center gap-0.5">
                            <SectionTitle>Stripe</SectionTitle>

                            <InfoPopover title="Stripe">
                                Read-only transaction history for rental
                                payments and other income. Rules can match a
                                customer, description or metadata.
                            </InfoPopover>
                        </div>
                    ),
                }}
            />
        </Workspace>
    );
};
