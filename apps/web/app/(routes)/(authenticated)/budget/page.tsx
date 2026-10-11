import {
    ScrollArea,
    ScrollBar,
} from "@repo/design-system/components/scroll-area";
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { createMetadata } from "@repo/seo/metadata";
import { IconTable, IconTrendingUpDown, IconWallet } from "@tabler/icons-react";
import type { Metadata } from "next";
import { BudgetTabsAside } from "@/app/components/wealth/budget/tabs-aside";
import { BudgetDialog, BudgetView } from "@/app/components/wealth/budget-view";
import {
    EmptyState,
    LoadState,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "@/app/components/wealth/workspace";

export const metadata: Metadata = createMetadata({
    title: "Budget",
});

export default function Page() {
    return (
        <Workspace
            refined
            title="Budget"
            icon={<IconWallet aria-hidden="true" />}
            actions={<BudgetDialog />}
        >
            <Tabs defaultValue="tab-1" className="relative w-full flex-1">
                <div className="relative flex h-auto w-full flex-row items-end justify-between gap-0.5 bg-transparent p-0 before:absolute before:inset-x-0 before:-bottom-px before:h-px before:bg-border">
                    <TabsList
                        variant="line"
                        className="h-[unset]! w-full items-end justify-start"
                    >
                        <div className="w-fit">
                            <TabsTrigger value="tab-1">
                                <IconTrendingUpDown
                                    stroke={2}
                                    aria-hidden="true"
                                />
                                Overview
                            </TabsTrigger>

                            <TabsTrigger value="tab-2">
                                <IconTable stroke={2} aria-hidden="true" />
                                Budget items
                                {/* <Badge
                            className="ms-1.5 min-w-5 bg-primary/15 px-1"
                            variant="secondary"
                        >
                            3
                        </Badge> */}
                            </TabsTrigger>
                        </div>
                    </TabsList>

                    <BudgetTabsAside />
                </div>

                <TabsContent value="tab-1">
                    <BudgetView />
                </TabsContent>

                <TabsContent value="tab-2">
                    <p className="pt-1 text-center text-muted-foreground text-xs">
                        Content for Tab 2
                    </p>
                </TabsContent>
            </Tabs>
        </Workspace>
    );
}
