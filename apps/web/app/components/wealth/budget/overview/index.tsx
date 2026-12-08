import { TabsContent } from "@repo/design-system/components/tabs";
import type { JSX } from "react";
import { OverviewProvider } from "@/app/components/wealth/overview/overview-provider";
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
import { SectionDescription, SectionTitle } from "../../shared/section";
import { TextLink } from "../../shared/text-link";
import { BudgetPlanContent } from "../plan-provider";
import { BudgetSavingsHeading } from "../savings-heading";
import { BreakdownHeading } from "./breakdown/heading";
import { BudgetOverview } from "./content";
import { BudgetOverviewHero } from "./hero";

/** Supplies the overview content with its headings and guidance from the server. */
export const BudgetOverviewPanel = (): JSX.Element => (
    <TabsContent value="overview">
        <OverviewProvider>
            <BudgetPlanContent>
                <BudgetOverview
                    hero={<BudgetOverviewHero />}
                    balanceHeading={<BalanceHeading />}
                    breakdownHeading={<BreakdownHeading />}
                    savingsHeading={<BudgetSavingsHeading />}
                    paydayHeading={<PaydayHeading />}
                >
                    <Notice>
                        Loan repayments include principal and interest. Rent is
                        shown before property costs and tax. Add those costs and
                        everyday spending as needed. Existing manual items are
                        kept: archive any that duplicate a linked source in
                        Budget items. Actual transactions remain separate in{" "}
                        <TextLink href="/transactions">Transactions</TextLink>.
                    </Notice>
                </BudgetOverview>
            </BudgetPlanContent>
        </OverviewProvider>
    </TabsContent>
);

const BalanceHeading = (): JSX.Element => (
    <div key="balance-heading">
        <div className="flex items-center gap-1.5">
            <SectionTitle>Your monthly balance</SectionTitle>

            <HelpCallout>
                <HelpCalloutTrigger aria-label="About Your monthly balance" />

                <HelpCalloutContent>
                    <HelpCalloutHeader>
                        <HelpCalloutTitle>
                            Your monthly balance
                        </HelpCalloutTitle>

                        <HelpCalloutClose />
                    </HelpCalloutHeader>

                    <HelpCalloutDescription>
                        Includes take-home employment pay, rent, loan repayments
                        and your budget items. Weekly amounts use 52 payments
                        per year; fortnightly amounts use 26. Savings
                        allocations are reserved separately from spending. Gross
                        salary, bonuses and employer super are excluded.
                        Upcoming sources join the totals on their start date.
                        Filters do not change these totals.
                    </HelpCalloutDescription>
                </HelpCalloutContent>
            </HelpCallout>
        </div>

        <SectionDescription>
            Income, planned costs and savings · monthly averages in your
            reporting currency
        </SectionDescription>
    </div>
);

const PaydayHeading = (): JSX.Element => (
    <div key="payday-heading">
        <div className="flex items-center gap-1.5">
            <SectionTitle>When your income arrives</SectionTitle>

            <HelpCallout>
                <HelpCalloutTrigger aria-label="About When your income arrives" />

                <HelpCalloutContent>
                    <HelpCalloutHeader>
                        <HelpCalloutTitle>
                            When your income arrives
                        </HelpCalloutTitle>

                        <HelpCalloutClose />
                    </HelpCalloutHeader>

                    <HelpCalloutDescription>
                        Converts monthly allocations to your income's pay cycle.
                        Shared expenses are split proportionally across income
                        sources; individually funded expenses go to their
                        selected source. Savings use each source's remaining
                        income after commitments. Amounts are rounded together
                        to the cent. This plans regular set-asides, not exact
                        bill timing or bank instructions. Review due dates and
                        current balances before moving money.
                    </HelpCalloutDescription>
                </HelpCalloutContent>
            </HelpCallout>
        </div>

        <SectionDescription>
            A practical set-aside plan for each payment.
        </SectionDescription>
    </div>
);
