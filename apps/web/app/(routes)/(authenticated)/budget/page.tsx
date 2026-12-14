import {
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { createPrivateMetadata } from "@repo/seo/metadata";
import { IconTable, IconTrendingUpDown, IconWallet } from "@tabler/icons-react";
import type { Metadata } from "next";
import type { ReactElement } from "react";
import { Loading } from "@/app/components/loading";
import { BudgetItemsPanel } from "@/app/components/wealth/budget/items";
import { BudgetOverview } from "@/app/components/wealth/budget/overview";
import {
    BudgetPlanContent,
    BudgetPlanProvider,
} from "@/app/components/wealth/budget/plan-provider";
import { BudgetOverviewSample } from "@/app/components/wealth/budget/sample";
import { BudgetTabsAside } from "@/app/components/wealth/budget/tabs-aside";
import { UrlTabs } from "@/app/components/wealth/shared/url-tabs";
import { Workspace } from "@/app/components/wealth/shared/workspace";
import { readBudgetCategoryIcons } from "@/lib/wealth/budget-category-icons";
import { requireWealthUser } from "@/lib/wealth/server";

export const metadata: Metadata = createPrivateMetadata({ title: "Budget" });

/** Share the authorised category icons across tabs while the selected plan loads. */
const Page = async (): Promise<ReactElement> => {
    const categoryIcons = await readBudgetCategoryIcons(
        await requireWealthUser(),
    );

    return (
        <BudgetPlanProvider>
            <Workspace
                refined
                title="Budget"
                icon={<IconWallet aria-hidden="true" />}
            >
                <UrlTabs
                    values={["overview", "items"]}
                    defaultValue="overview"
                    className="relative w-full flex-1 gap-0"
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

                    <TabsContent value="overview" className="p-0">
                        <BudgetPlanContent
                            fallback={
                                <Loading label="Loading budget overview…">
                                    <BudgetOverviewSample />
                                </Loading>
                            }
                        >
                            <BudgetOverview categoryIcons={categoryIcons} />
                        </BudgetPlanContent>
                    </TabsContent>

                    <BudgetItemsPanel categoryIcons={categoryIcons} />
                </UrlTabs>
            </Workspace>
        </BudgetPlanProvider>
    );
};

export default Page;
