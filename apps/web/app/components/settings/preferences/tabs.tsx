"use client";

import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/ui/tabs";
import { useIsMobile } from "@repo/design-system/hooks/use-mobile";
import { IconAdjustmentsHorizontal, IconCategory } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import type { ReactElement, ReactNode } from "react";
import { useUrlTab } from "@/lib/navigation/use-url-tab";

const PREFERENCES = [
    { value: "general", label: "General", icon: IconAdjustmentsHorizontal },
    { value: "categories", label: "Categories", icon: IconCategory },
] as const;

const Categories = dynamic(
    () => import("./categories").then((module) => module.Categories),
    {
        loading: () => <p role="status">Loading categories…</p>,
    },
);

/** Keeps tab selection in the URL and adapts keyboard navigation to the mobile layout. */
export const PreferenceTabs = ({
    children,
}: {
    children: ReactNode;
}): ReactElement => {
    const mobile = useIsMobile();
    const [tab, setTab] = useUrlTab({
        values: PREFERENCES.map(({ value }) => value),
        defaultValue: "general",
        queryKey: "tab",
    });

    return (
        <Tabs
            value={tab}
            onValueChange={setTab}
            orientation={mobile ? "horizontal" : "vertical"}
            className="min-w-0 items-start gap-5 md:gap-7"
        >
            <TabsList
                aria-label="User preferences"
                className="w-full shrink-0 gap-1 bg-transparent p-0 group-data-horizontal/tabs:h-auto md:sticky md:top-20 md:w-40"
            >
                {PREFERENCES.map(({ value, label, icon: Icon }) => (
                    <TabsTrigger
                        key={value}
                        value={value}
                        className="h-10 gap-2.5 px-3 text-base text-muted-foreground hover:bg-kumo-tint data-active:bg-primary/10 data-active:text-primary group-data-[variant=default]/tabs-list:data-active:shadow-none dark:data-active:border-transparent dark:data-active:bg-primary/10 dark:data-active:text-primary"
                    >
                        <Icon aria-hidden="true" className="size-4.5" />

                        {label}
                    </TabsTrigger>
                ))}
            </TabsList>

            <TabsContent value="general" className="w-full min-w-0" keepMounted>
                {children}
            </TabsContent>

            <TabsContent value="categories" className="w-full min-w-0">
                {tab === "categories" && <Categories />}
            </TabsContent>
        </Tabs>
    );
};
