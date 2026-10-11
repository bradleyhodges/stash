"use client";

import {
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import type { ComponentProps, ReactNode } from "react";
import styles from "./workspace-motion.module.css";

/** Shared view navigation; Base UI owns focus, keyboard navigation and panel associations. */
export function ViewTabsList({
    label,
    items,
}: {
    label: string;
    items: readonly { value: string; label: ReactNode; icon?: ReactNode }[];
}) {
    return (
        <div className={styles.tabScroller}>
            <TabsList
                aria-label={label}
                variant="line"
                className={styles.tabList}
            >
                {items.map((item) => (
                    <TabsTrigger
                        key={item.value}
                        value={item.value}
                        className={styles.tab}
                    >
                        {item.icon}
                        {item.label}
                    </TabsTrigger>
                ))}
            </TabsList>
        </div>
    );
}

/** Animate only the visible panel; keepMounted remains available for unsaved scenarios. */
export function ViewTabsPanel({
    className,
    ...props
}: Omit<ComponentProps<typeof TabsContent>, "className"> & {
    className?: string;
}) {
    return (
        <TabsContent
            {...props}
            className={`${styles.panel} ${className ?? ""}`}
        />
    );
}
