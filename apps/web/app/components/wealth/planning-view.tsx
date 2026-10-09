"use client";

import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import {
    IconCalculator,
    IconChartLine,
    IconCreditCard,
} from "@tabler/icons-react";
import { useState } from "react";
import { PlanningFire } from "./planning-fire";
import { PlanningLoan } from "./planning-loan";
import { PlanningTax } from "./planning-tax";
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
            title="Planning"
            description="Explore your next financial decision with transparent assumptions and calculations. Scenario results are estimates, shown in Australian dollars."
        >
            <Tabs
                value={tool}
                onValueChange={(value) => setTool(value as typeof tool)}
                className="min-w-0 gap-5"
            >
                <div className="overflow-x-auto overflow-y-hidden border-kumo-line border-b pb-1">
                    <TabsList
                        aria-label="Planning tools"
                        variant="line"
                        className="h-11 w-max min-w-full justify-start gap-5 px-0"
                    >
                        {TOOLS.map(({ id, label, Icon }) => (
                            <TabsTrigger
                                key={id}
                                value={id}
                                className="h-full flex-none rounded-none px-1 after:bg-primary data-active:text-primary"
                            >
                                <Icon className="size-4" aria-hidden="true" />
                                {label}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </div>
                <TabsContent value="tax" keepMounted>
                    <PlanningTax />
                </TabsContent>
                <TabsContent value="fire" keepMounted>
                    <PlanningFire />
                </TabsContent>
                <TabsContent value="loan" keepMounted>
                    <PlanningLoan />
                </TabsContent>
            </Tabs>
        </Workspace>
    );
}
