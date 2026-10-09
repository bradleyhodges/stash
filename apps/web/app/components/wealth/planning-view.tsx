"use client";

import { Tabs } from "@repo/design-system/components/tabs";
import {
    IconCalculator,
    IconChartLine,
    IconCreditCard,
} from "@tabler/icons-react";
import { useState } from "react";
import { PlanningFire } from "./planning-fire";
import { PlanningLoan } from "./planning-loan";
import { PlanningTax } from "./planning-tax";
import { ViewTabsList, ViewTabsPanel } from "./view-tabs";
import { Workspace } from "./workspace";

const TOOLS = [
    { id: "tax", label: "Salary & tax", Icon: IconCalculator },
    { id: "fire", label: "Financial independence", Icon: IconChartLine },
    { id: "loan", label: "Loan payoff", Icon: IconCreditCard },
] as const;

export function PlanningView() {
    const [tool, setTool] = useState<(typeof TOOLS)[number]["id"]>("tax");
    return (
        <Workspace
            refined
            title="Planning"
            description="Explore your next financial decision with transparent assumptions and calculations. Scenario results are estimates, shown in Australian dollars."
        >
            <Tabs
                value={tool}
                onValueChange={(value) => setTool(value as typeof tool)}
                className="min-w-0 gap-5"
            >
                <ViewTabsList
                    label="Planning tools"
                    items={TOOLS.map(({ id, label, Icon }) => ({
                        value: id,
                        label,
                        icon: <Icon className="size-4" aria-hidden="true" />,
                    }))}
                />
                <ViewTabsPanel value="tax" keepMounted>
                    <PlanningTax />
                </ViewTabsPanel>
                <ViewTabsPanel value="fire" keepMounted>
                    <PlanningFire />
                </ViewTabsPanel>
                <ViewTabsPanel value="loan" keepMounted>
                    <PlanningLoan />
                </ViewTabsPanel>
            </Tabs>
        </Workspace>
    );
}
