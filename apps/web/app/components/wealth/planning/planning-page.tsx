import { Tabs } from "@repo/design-system/components/tabs";
import {
    IconCalculator,
    IconChartLine,
    IconCreditCard,
} from "@tabler/icons-react";
import { ViewTabsList, ViewTabsPanel } from "../shared/view-tabs";
import { Workspace } from "../shared/workspace";
import { FireSection } from "./fire/section";
import { LoanSection } from "./loan/section";
import { TaxSection } from "./tax/section";

export function PlanningPage() {
    return (
        <Workspace
            refined
            title="Planning"
            description="Compare scenarios in Australian dollars. Results are estimates."
        >
            <Tabs defaultValue="tax" className="min-w-0 gap-5">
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
                <ViewTabsPanel value="fire" keepMounted>
                    <FireSection />
                </ViewTabsPanel>
                <ViewTabsPanel value="loan" keepMounted>
                    <LoanSection />
                </ViewTabsPanel>
            </Tabs>
        </Workspace>
    );
}
