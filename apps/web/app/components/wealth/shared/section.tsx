import {
    Frame,
    FrameHeader,
    FramePanel,
} from "@repo/design-system/components/frame";
import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, JSX } from "react";
import styles from "./workspace-motion.module.css";

/** Compose a section's heading, actions and body without coupling their contents. */
export const Section = ({
    className,
    children,
    ...props
}: ComponentProps<"section">): JSX.Element => (
    <section className={cn(styles.section, "min-w-0", className)} {...props}>
        <Frame className="rounded-lg border border-kumo-line bg-kumo-tint p-0">
            {children}
        </Frame>
    </section>
);

export const SectionHeader = ({
    className,
    ...props
}: ComponentProps<"header">): JSX.Element => (
    <FrameHeader
        className={cn(
            "flex-row flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5",
            className,
        )}
        {...props}
    />
);

export const SectionTitle = ({
    className,
    ...props
}: ComponentProps<"h2">): JSX.Element => (
    <h2 className={cn("text-base font-semibold", className)} {...props} />
);

export const SectionDescription = ({
    className,
    ...props
}: ComponentProps<"p">): JSX.Element => (
    <p
        className={cn(
            "mt-1 max-w-3xl text-xs leading-5 text-kumo-subtle",
            className,
        )}
        {...props}
    />
);

export const SectionContent = ({
    className,
    ...props
}: ComponentProps<"div">): JSX.Element => (
    <FramePanel
        className={cn(
            "min-w-0 space-y-4 rounded-lg border-0 border-t border-kumo-line p-4 shadow-none before:hidden sm:p-5",
            className,
        )}
        {...props}
    />
);
