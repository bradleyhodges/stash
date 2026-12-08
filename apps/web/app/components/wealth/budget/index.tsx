import { TabsList, TabsTrigger } from "@repo/design-system/components/tabs";
import { IconTable, IconTrendingUpDown, IconWallet } from "@tabler/icons-react";
import type { JSX } from "react";
import { UrlTabs } from "@/app/components/wealth/shared/url-tabs";
import { Workspace } from "@/app/components/wealth/shared/workspace";
import { readBudgetCategoryIcons } from "@/lib/wealth/budget-category-icons";
import { requireWealthUser } from "@/lib/wealth/server";
import { BudgetItemsPanel } from "./items";
import { BudgetOverviewPanel } from "./overview";
import { BudgetPlanProvider } from "./plan-provider";
import { BudgetTabsAside } from "./tabs-aside";

/** Loads the signed-in user's category icons before composing the budget workspace. */
export const BudgetPage = async (): Promise<JSX.Element> => {
    const categoryIcons = await readBudgetCategoryIcons(
        await requireWealthUser(),
    );

    return (
        <BudgetPlanProvider>
            <Workspace
                refined
                title="Budget"
                icon={<IconWallet aria-hidden="true" />}
                // actions={<BudgetEditToggle />}
            >
                <UrlTabs
                    values={["overview", "items"]}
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

                    <BudgetOverviewPanel categoryIcons={categoryIcons} />

                    <BudgetItemsPanel categoryIcons={categoryIcons} />
                </UrlTabs>
            </Workspace>
        </BudgetPlanProvider>
    );
};
