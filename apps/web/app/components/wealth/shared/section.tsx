import {
    Frame,
    FrameHeader,
    FramePanel,
} from "@repo/design-system/components/frame";
import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps } from "react";

import styles from "./workspace-motion.module.css";

/** Compose a section's heading, actions and body without coupling their contents. */
export function Section({
    className,
    children,
    ...props
}: ComponentProps<"section">) {
    return (
        <section
            className={cn(styles.section, "min-w-0", className)}
            {...props}
        >
            <Frame className="rounded-lg border border-kumo-line bg-kumo-tint p-0">
                {children}
            </Frame>
        </section>
    );
}

export function SectionHeader({
    className,
    ...props
}: ComponentProps<"header">) {
    return (
        <FrameHeader
            className={cn(
                "flex-row flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5",
                className,
            )}
            {...props}
        />
    );
}

export function SectionTitle({ className, ...props }: ComponentProps<"h2">) {
    return (
        <h2 className={cn("text-base font-semibold", className)} {...props} />
    );
}

export function SectionDescription({
    className,
    ...props
}: ComponentProps<"p">) {
    return (
        <p
            className={cn(
                "mt-1 max-w-3xl text-xs leading-5 text-kumo-subtle",
                className,
            )}
            {...props}
        />
    );
}

export function SectionContent({ className, ...props }: ComponentProps<"div">) {
    return (
        <FramePanel
            className={cn(
                "min-w-0 space-y-4 rounded-lg border-0 border-t border-kumo-line p-4 shadow-none before:hidden sm:p-5",
                className,
            )}
            {...props}
        />
    );
}
