"use client";

import { Tabs } from "@repo/design-system/components/tabs";
import type { ComponentProps, JSX } from "react";
import { useUrlTab } from "@/lib/navigation/use-url-tab";

/** A URL-controlled root that keeps server-rendered tab contents composable. */
export const UrlTabs = ({
    values,
    defaultValue,
    ...props
}: Omit<
    ComponentProps<typeof Tabs>,
    "value" | "defaultValue" | "onValueChange"
> & {
    values: readonly string[];
    defaultValue: string;
}): JSX.Element => {
    const [value, setValue] = useUrlTab({ values, defaultValue });

    return <Tabs {...props} value={value} onValueChange={setValue} />;
};
