"use client";

import type { JSX, ReactNode } from "react";
import { BudgetSavings } from "./allocation-list";
import { BudgetInsights } from "./insights";
import { BudgetPayday } from "./payday";
import { useBudgetPagePlan } from "./plan-provider";

export const BudgetOverview = ({
    balanceHeading,
    breakdownHeading,
    savingsHeading,
    paydayHeading,
    children,
}: {
    balanceHeading: ReactNode;
    breakdownHeading: ReactNode;
    savingsHeading: ReactNode;
    paydayHeading: ReactNode;
    children: ReactNode;
}): JSX.Element | null => {
    const { data: plan } = useBudgetPagePlan();
    if (!plan) return null;

    return (
        <div className="space-y-5">
            <BudgetInsights
                plan={plan}
                balanceHeading={balanceHeading}
                breakdownHeading={breakdownHeading}
            />

            <div className="grid items-start gap-5 xl:grid-cols-2">
                <BudgetSavings plan={plan} heading={savingsHeading} />

                <BudgetPayday plan={plan} heading={paydayHeading} />
            </div>

            {children}
        </div>
    );
};
