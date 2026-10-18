"use client";

import {
    Tabs as BaseTabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { cn } from "@repo/design-system/lib/utils";
import type { motion } from "framer-motion";
import type { ComponentProps, ReactNode } from "react";
import { FormTabErrors, useOptionalAppForm } from "../forms/form-state";
import styles from "./workspace-motion.module.css";

/** Shared view navigation; Base UI owns focus, keyboard navigation and panel associations. */
export function ViewTabsList({
    label,
    items,
    className,
    noScroller = false,
    triggerClassName,
}: {
    label: string;
    items: readonly { value: string; label: ReactNode; icon?: ReactNode }[];
    className?: string;
    noScroller?: boolean;
    triggerClassName?: string;
}) {
    return (
        <div
            className={cn(
                "h-10.5! min-w-0 shrink-0 p-0!",
                !noScroller &&
                    "max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                className,
            )}
        >
            <TabsList
                aria-label={label}
                className="w-max min-w-full"
                containerClassName="w-max min-w-full flex-none flex-nowrap"
            >
                {items.map((item) => (
                    <TabsTrigger
                        key={item.value}
                        value={item.value}
                        className={cn(
                            "h-9 flex-none transition-colors dark:not-data-active:has-data-[slot='form-tab-errors']:text-red-300 dark:not-data-active:has-data-[slot='form-tab-errors']:hover:text-red-200",
                            triggerClassName,
                        )}
                    >
                        {item.icon}
                        {item.label}
                        <FormTabErrors value={item.value} />
                    </TabsTrigger>
                ))}
            </TabsList>
        </div>
    );
}

/** Animate only the visible panel; keepMounted remains available for unsaved scenarios. */
export function ViewTabsPanel({
    className,
    motionProps,
    noWorkspaceStyles = false,
    ...props
}: Omit<ComponentProps<typeof TabsContent>, "className"> & {
    motionProps?: ComponentProps<typeof motion.div>;
    noWorkspaceStyles?: boolean;
    className?: string;
}) {
    const form = useOptionalAppForm();
    return (
        <TabsContent
            {...props}
            keepMounted={props.keepMounted ?? Boolean(form)}
            data-form-tab={String(props.value)}
            className={cn(!noWorkspaceStyles && styles.panel, className)}
        />
    );

    // const reduced = useReducedMotion();

    // return (
    //     <motion.div
    //         key={props.key ?? props.value ?? undefined}
    //         layout="position"
    //         initial={{
    //             height: 0,
    //             opacity: 0,
    //         }}
    //         animate={{
    //             opacity: 1,
    //             height: "auto",
    //             transition: {
    //                 height: { duration: 0.3, ease: "easeInOut" },
    //                 // Wait for the container height/fade to finish before animating children
    //                 when: "beforeChildren",
    //                 staggerChildren: 0.4,
    //             },
    //         }}
    //         exit={{
    //             opacity: 0,
    //             transition: {
    //                 height: { duration: 0.3, ease: "easeInOut" },
    //                 when: "afterChildren", // children exit first, then height collapses
    //             },
    //         }}
    //         transition={{ duration: reduced ? 0 : 0.16, ease: "easeInOut" }}
    //         {...motionProps}
    //         className={cn("w-full", className)}
    //     >
    //         <TabsContent
    //             {...props}
    //             className={cn(styles.panel, "self-start", className)}
    //         />
    //     </motion.div>
    // );
}

export const Tabs = ({
    className,
    // children,
    ...props
}: React.ComponentProps<typeof BaseTabs>) => {
    return <BaseTabs {...props} className={className} />;

    // return (
    //     <BaseTabs
    //         {...props}
    //         className={cn(
    //             "w-full flex-col items-start justify-start",
    //             className,
    //         )}
    //     >
    //         <AnimatePresence mode="popLayout">{children}</AnimatePresence>
    //     </BaseTabs>
    // );
};
