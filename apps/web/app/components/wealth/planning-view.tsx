"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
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
            <nav
                aria-label="Planning tools"
                className="flex flex-wrap gap-2 border-kumo-line border-b pb-5"
            >
                {TOOLS.map(({ id, label, Icon }) => (
                    <Button
                        key={id}
                        variant={tool === id ? "primary" : "secondary"}
                        aria-pressed={tool === id}
                        icon={<Icon className="size-4" />}
                        onClick={() => setTool(id)}
                    >
                        {label}
                    </Button>
                ))}
            </nav>
            <div hidden={tool !== "tax"}>
                <PlanningTax />
            </div>
            <div hidden={tool !== "fire"}>
                <PlanningFire />
            </div>
            <div hidden={tool !== "loan"}>
                <PlanningLoan />
            </div>
        </Workspace>
    );
}
