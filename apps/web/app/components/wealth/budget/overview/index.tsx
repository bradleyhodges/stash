import { TabsContent } from "@repo/design-system/components/tabs";
import type { ComponentProps, JSX } from "react";
import { Notice } from "../../shared/notice";
import { TextLink } from "../../shared/text-link";
import { BudgetPlanContent } from "../plan-provider";
import { BreakdownHeading } from "./breakdown/heading";
import { BudgetOverview } from "./content";

/** Supplies the overview with the same configured category icons as Budget items. */
export const BudgetOverviewPanel = ({
    categoryIcons,
}: Pick<
    ComponentProps<typeof BudgetOverview>,
    "categoryIcons"
>): JSX.Element => (
    <TabsContent value="overview">
        <BudgetPlanContent>
            <BudgetOverview
                categoryIcons={categoryIcons}
                breakdownHeading={<BreakdownHeading />}
            >
                <Notice>
                    Loan repayments include principal and interest. Rent is
                    shown before property costs and tax. Add those costs and
                    everyday spending as needed. Archive any manual items that
                    duplicate a linked source in Budget items. View individual
                    expenses in{" "}
                    <TextLink href="/transactions">Transactions</TextLink>.
                </Notice>
            </BudgetOverview>
        </BudgetPlanContent>
    </TabsContent>
);
