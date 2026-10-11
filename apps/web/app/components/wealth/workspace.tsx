"use client";

import { Badge } from "@repo/design-system/components/badge";
import {
    Frame,
    FrameHeader,
    FramePanel,
} from "@repo/design-system/components/frame";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { InfoPopover } from "./info-popover";
import styles from "./workspace-motion.module.css";
import { WorkspaceSkeleton } from "./workspace-skeleton";

/** Shared page structure keeps finance screens consistent with the portal shell. */
export function Workspace({
    title,
    icon,
    description,
    actions,
    children,
    refined = false,
}: {
    title: string;
    icon?: ReactNode;
    description?: string;
    refined?: boolean;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div
            className={cn(
                "mx-auto w-full min-w-0 max-w-[1440px] space-y-6 px-4 py-6 sm:px-7 lg:py-12",
                refined && styles.refined,
            )}
        >
            <header className="flex flex-wrap items-center justify-between gap-4 lg:mb-10">
                <div className="max-w-2xl">
                    <h1 className="flex items-center gap-2.5 font-bold text-2xl leading-tight tracking-tight">
                        {icon && (
                            <span className="flex size-6 items-center justify-center">
                                {icon}
                            </span>
                        )}
                        <span>{title}</span>
                    </h1>
                    {description && (
                        <p className="mt-1 text-[#1f293799] text-base leading-5">
                            {description}
                        </p>
                    )}
                </div>

                {actions && (
                    <div className="flex flex-wrap items-center gap-2">
                        {actions}
                    </div>
                )}
            </header>

            {children}
        </div>
    );
}

export function Metrics({
    items,
}: {
    items: {
        label: string;
        value: ReactNode;
        detail?: string;
        help?: string;
    }[];
}) {
    return (
        <dl
            className={`${styles.metrics} grid grid-cols-2 overflow-hidden rounded-lg border border-kumo-line bg-background lg:flex`}
        >
            {items.map((item) => (
                <div
                    key={item.label}
                    className="min-w-0 flex-1 border-kumo-line p-4 last:odd:col-span-2 even:border-l lg:border-l lg:p-5 lg:first:border-l-0 max-lg:[&:nth-child(n+3)]:border-t"
                >
                    <dt className="flex min-h-3 items-center gap-1 text-kumo-subtle text-sm">
                        {item.label}
                        {item.help && (
                            <InfoPopover title={item.label}>
                                {item.help}
                            </InfoPopover>
                        )}
                    </dt>

                    <dd className="mt-2 font-semibold text-2xl tabular-nums tracking-tight">
                        {item.value}
                    </dd>

                    {item.detail && (
                        <p className="mt-1 text-kumo-subtle text-xs leading-5">
                            {item.detail}
                        </p>
                    )}
                </div>
            ))}
        </dl>
    );
}

export function Section({
    title,
    description,
    actions,
    children,
    className,
    help,
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    help?: string;
}) {
    return (
        <section className={`${styles.section} min-w-0`}>
            <Frame className="rounded-lg border border-kumo-line bg-kumo-tint p-0">
                <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div>
                        <div className="flex items-center gap-0.5">
                            <h2 className="font-semibold text-base">{title}</h2>

                            {help && (
                                <InfoPopover title={title}>{help}</InfoPopover>
                            )}
                        </div>

                        {description && (
                            <p className="mt-1 max-w-3xl text-kumo-subtle text-xs leading-5">
                                {description}
                            </p>
                        )}
                    </div>

                    {actions}
                </FrameHeader>

                <FramePanel
                    className={cn(
                        "min-w-0 space-y-4 rounded-lg border-0 border-kumo-line border-t p-4 shadow-none before:hidden sm:p-5",
                        className,
                    )}
                >
                    {children}
                </FramePanel>
            </Frame>
        </section>
    );
}

export function EmptyState({
    title,
    description,
    action,
}: {
    title: string;
    description: string;
    action?: ReactNode;
}) {
    return (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 bg-kumo-tint/40 px-6 py-10 text-center">
            <h3 className="font-medium">{title}</h3>
            <p className="max-w-md text-kumo-subtle text-sm leading-6">
                {description}
            </p>
            {action}
        </div>
    );
}

export function Notice({ children }: { children: ReactNode }) {
    return (
        <div className="flex items-start gap-2 border-kumo-line border-l-2 pl-4 text-kumo-subtle text-sm leading-6">
            <IconAlertCircle
                className="mt-1 size-4 shrink-0"
                aria-hidden="true"
            />
            <div>{children}</div>
        </div>
    );
}

export function LoadState({
    error,
    retry,
}: {
    error?: Error | null;
    retry: () => void;
}) {
    if (error)
        return (
            <div role="alert" className="space-y-4 py-10">
                <h2 className="font-medium">
                    Your financial information couldn’t be loaded
                </h2>
                <p className="text-kumo-subtle text-sm">{error.message}</p>
                <Button
                    variant="secondary"
                    onClick={retry}
                    icon={<IconRefresh className="size-4" />}
                >
                    Try again
                </Button>
            </div>
        );

    return <WorkspaceSkeleton />;
}

export function TextLink({
    href,
    children,
}: {
    href: string;
    children: ReactNode;
}) {
    return (
        <Link
            href={href}
            className="font-medium text-kumo-link text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
        >
            {children}
        </Link>
    );
}

export function Status({
    children,
    tone = "neutral",
    className,
}: {
    children: ReactNode;
    tone?: "neutral" | "good" | "warning";
    className?: string;
}) {
    return (
        <Badge
            className={cn(
                "flex items-center gap-1.5",
                tone === "good"
                    ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                    : tone === "warning"
                      ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                      : "bg-kumo-tint/60 text-kumo-subtle",
                className,
            )}
        >
            <span className="relative flex size-1.5">
                <span
                    className={cn(
                        "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
                        tone === "good"
                            ? "bg-green-400"
                            : tone === "warning"
                              ? "bg-amber-400"
                              : "bg-primary",
                    )}
                ></span>
                <span
                    className={cn(
                        "relative inline-flex size-1.5 rounded-full",
                        tone === "good"
                            ? "bg-green-500"
                            : tone === "warning"
                              ? "bg-amber-500"
                              : "bg-primary",
                    )}
                />
            </span>

            <span className="font-medium text-xs leading-none">{children}</span>
        </Badge>
    );
}
