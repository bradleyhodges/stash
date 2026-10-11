import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { IconTable, IconTrendingUpDown, IconWallet } from "@tabler/icons-react";
import { BudgetDialog } from "@/app/components/wealth/budget/dialog";
import { BudgetItems } from "@/app/components/wealth/budget/items";
import { BudgetOverview } from "@/app/components/wealth/budget/overview";
import {
    BudgetPlanContent,
    BudgetPlanProvider,
} from "@/app/components/wealth/budget/plan-provider";
import { BudgetTabsAside } from "@/app/components/wealth/budget/tabs-aside";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "@/app/components/wealth/shared/help-callout";
import { Notice } from "@/app/components/wealth/shared/notice";
import {
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "@/app/components/wealth/shared/section";
import { TextLink } from "@/app/components/wealth/shared/text-link";
import { Workspace } from "@/app/components/wealth/shared/workspace";

export function BudgetPage() {
    return (
        <BudgetPlanProvider>
            <Workspace
                refined
                title="Budget"
                icon={<IconWallet aria-hidden="true" />}
                actions={<BudgetDialog />}
            >
                <Tabs
                    defaultValue="overview"
                    className="relative w-full flex-1"
                >
                    <div className="relative flex h-auto w-full flex-wrap items-end justify-between gap-4 bg-transparent p-0 before:absolute before:inset-x-0 before:-bottom-px before:h-px before:bg-border">
                        <TabsList
                            variant="line"
                            className="h-[unset]! w-fit items-end justify-start"
                        >
                            <TabsTrigger value="overview">
                                <IconTrendingUpDown
                                    stroke={2}
                                    aria-hidden="true"
                                />
                                Overview
                            </TabsTrigger>
                            <TabsTrigger value="items">
                                <IconTable stroke={2} aria-hidden="true" />
                                Budget items
                            </TabsTrigger>
                        </TabsList>
                        <BudgetTabsAside />
                    </div>
                    <TabsContent value="overview">
                        <BudgetPlanContent>
                            <BudgetOverview
                                balanceHeading={
                                    <div key="balance-heading">
                                        <div className="flex items-center gap-1.5">
                                            <SectionTitle>
                                                Your monthly balance
                                            </SectionTitle>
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
                                                        Includes take-home
                                                        employment pay, rent,
                                                        loan repayments and your
                                                        budget items. Weekly
                                                        amounts use 52 payments
                                                        per year; fortnightly
                                                        amounts use 26. Savings
                                                        allocations are reserved
                                                        separately from
                                                        spending. Gross salary,
                                                        bonuses and employer
                                                        super are excluded.
                                                        Upcoming sources join
                                                        the totals on their
                                                        start date. Filters do
                                                        not change these totals.
                                                    </HelpCalloutDescription>
                                                </HelpCalloutContent>
                                            </HelpCallout>
                                        </div>
                                        <SectionDescription>
                                            Income, planned costs and savings ·
                                            monthly average in AUD
                                        </SectionDescription>
                                    </div>
                                }
                                breakdownHeading={
                                    <div
                                        key="breakdown-heading"
                                        className="flex items-center gap-1.5"
                                    >
                                        <SectionTitle>
                                            Where the money goes
                                        </SectionTitle>
                                        <HelpCallout>
                                            <HelpCalloutTrigger aria-label="About Where the money goes" />
                                            <HelpCalloutContent>
                                                <HelpCalloutHeader>
                                                    <HelpCalloutTitle>
                                                        Where the money goes
                                                    </HelpCalloutTitle>
                                                    <HelpCalloutClose />
                                                </HelpCalloutHeader>
                                                <HelpCalloutDescription>
                                                    Monthly planned expenses and
                                                    savings allocations. Income
                                                    and bank transfers are not
                                                    counted as expenses. This
                                                    shows allocation, not actual
                                                    transaction spending.
                                                </HelpCalloutDescription>
                                            </HelpCalloutContent>
                                        </HelpCallout>
                                    </div>
                                }
                                savingsHeading={
                                    <div key="savings-heading">
                                        <div className="flex items-center gap-1.5">
                                            <SectionTitle>
                                                Give your savings a job
                                            </SectionTitle>
                                            <HelpCallout>
                                                <HelpCalloutTrigger aria-label="About Give your savings a job" />
                                                <HelpCalloutContent>
                                                    <HelpCalloutHeader>
                                                        <HelpCalloutTitle>
                                                            Give your savings a
                                                            job
                                                        </HelpCalloutTitle>
                                                        <HelpCalloutClose />
                                                    </HelpCalloutHeader>
                                                    <HelpCalloutDescription>
                                                        Savings allocations
                                                        reduce left to allocate,
                                                        but are not spending.
                                                        They appear in your
                                                        payday transfer plan.
                                                        Multiple goals can use
                                                        one account without each
                                                        claiming its entire
                                                        balance.
                                                    </HelpCalloutDescription>
                                                </HelpCalloutContent>
                                            </HelpCallout>
                                        </div>
                                        <SectionDescription>
                                            Reserve money for the things you’re
                                            working towards.
                                        </SectionDescription>
                                    </div>
                                }
                                paydayHeading={
                                    <div key="payday-heading">
                                        <div className="flex items-center gap-1.5">
                                            <SectionTitle>
                                                When your income arrives
                                            </SectionTitle>
                                            <HelpCallout>
                                                <HelpCalloutTrigger aria-label="About When your income arrives" />
                                                <HelpCalloutContent>
                                                    <HelpCalloutHeader>
                                                        <HelpCalloutTitle>
                                                            When your income
                                                            arrives
                                                        </HelpCalloutTitle>
                                                        <HelpCalloutClose />
                                                    </HelpCalloutHeader>
                                                    <HelpCalloutDescription>
                                                        Converts monthly
                                                        allocations to your
                                                        income’s pay cycle.
                                                        Shared expenses are
                                                        split proportionally
                                                        across income sources;
                                                        individually funded
                                                        expenses go to their
                                                        selected source. Savings
                                                        use each source’s
                                                        remaining income after
                                                        commitments. Amounts are
                                                        rounded together to the
                                                        cent. This plans regular
                                                        set-asides, not exact
                                                        bill timing or bank
                                                        instructions. Review due
                                                        dates and current
                                                        balances before moving
                                                        money.
                                                    </HelpCalloutDescription>
                                                </HelpCalloutContent>
                                            </HelpCallout>
                                        </div>
                                        <SectionDescription>
                                            A practical set-aside plan for each
                                            payment.
                                        </SectionDescription>
                                    </div>
                                }
                            >
                                <Notice>
                                    Loan repayments include principal and
                                    interest. Rent is shown before property
                                    costs and tax. Add those costs and everyday
                                    spending as needed. Existing manual items
                                    are kept: archive any that duplicate a
                                    linked source in Budget items. Actual
                                    transactions remain separate in{" "}
                                    <TextLink href="/transactions">
                                        Transactions
                                    </TextLink>
                                    .
                                </Notice>
                            </BudgetOverview>
                        </BudgetPlanContent>
                    </TabsContent>
                    <TabsContent value="items">
                        <BudgetPlanContent>
                            <BudgetItems
                                sectionHeader={
                                    <SectionHeader>
                                        <div>
                                            <SectionTitle>
                                                One connected plan
                                            </SectionTitle>
                                            <SectionDescription>
                                                Income and repayments update
                                                from their original records.
                                                Organise each item by category
                                                and the account it uses.
                                            </SectionDescription>
                                        </div>
                                        <TextLink href="/bills">
                                            Open bills calendar
                                        </TextLink>
                                    </SectionHeader>
                                }
                            />
                        </BudgetPlanContent>
                    </TabsContent>
                </Tabs>
            </Workspace>
        </BudgetPlanProvider>
    );
}
