import {
    IconCalculator,
    IconChartLine,
    IconCreditCard,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { Workspace } from "../shared/workspace";
import { PlanningTabs } from "./tabs";
import { TaxSection } from "./tax";

export const PlanningPage = (): JSX.Element => (
    <Workspace
        refined
        title="Planning"
        description="Compare scenarios in your reporting currency. Salary and tax calculations use Australian rules and AUD. Results are estimates."
    >
        <PlanningTabs>
            <ViewTabsList
                label="Planning tools"
                items={[
                    {
                        value: "tax",
                        label: "Salary & tax",
                        icon: (
                            <IconCalculator
                                className="size-4"
                                aria-hidden="true"
                            />
                        ),
                    },
                    {
                        value: "fire",
                        label: "Financial independence",
                        icon: (
                            <IconChartLine
                                className="size-4"
                                aria-hidden="true"
                            />
                        ),
                    },
                    {
                        value: "loan",
                        label: "Loan payoff",
                        icon: (
                            <IconCreditCard
                                className="size-4"
                                aria-hidden="true"
                            />
                        ),
                    },
                ]}
            />

            <ViewTabsPanel value="tax" keepMounted>
                <TaxSection />
            </ViewTabsPanel>
        </PlanningTabs>
    </Workspace>
);
