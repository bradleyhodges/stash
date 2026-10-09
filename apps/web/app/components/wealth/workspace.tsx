"use client";

import {
    Frame,
    FrameHeader,
    FramePanel,
} from "@repo/design-system/components/frame";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { InfoPopover } from "./info-popover";

/** Shared page structure keeps finance screens consistent with the portal shell. */
export function Workspace({
    title,
    description,
    actions,
    children,
}: {
    title: string;
    description: string;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 px-4 py-6 sm:px-7 lg:py-8">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                    <h1 className="font-semibold text-2xl tracking-tight">
                        {title}
                    </h1>
                    <p className="mt-1.5 text-kumo-subtle text-sm leading-6">
                        {description}
                    </p>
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
        <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-kumo-line bg-background lg:flex">
            {items.map((item) => (
                <div
                    key={item.label}
                    className="min-w-0 flex-1 border-kumo-line p-4 last:odd:col-span-2 even:border-l lg:border-l lg:p-5 lg:first:border-l-0 max-lg:[&:nth-child(n+3)]:border-t"
                >
                    <dt className="flex min-h-7 items-center gap-1 text-kumo-subtle text-sm">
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
    help,
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
    children: ReactNode;
    help?: string;
}) {
    return (
        <section className="min-w-0">
            <Frame className="rounded-lg border border-kumo-line bg-kumo-tint/30 p-0">
                <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                    <div>
                        <div className="flex items-center gap-1">
                            <h2 className="font-semibold text-sm">{title}</h2>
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
                <FramePanel className="min-w-0 space-y-4 rounded-t-none rounded-b-lg border-0 border-kumo-line border-t p-4 shadow-none before:hidden sm:p-5">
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
    return (
        <div
            role="status"
            aria-label="Loading financial information"
            className="space-y-8 py-6"
        >
            <div className="grid grid-cols-3 gap-8">
                {[1, 2, 3].map((key) => (
                    <div
                        key={key}
                        className="h-20 animate-pulse bg-kumo-tint"
                    />
                ))}
            </div>
            <div className="h-60 animate-pulse bg-kumo-tint" />
            <span className="sr-only">Loading your financial information…</span>
        </div>
    );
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
}: {
    children: ReactNode;
    tone?: "neutral" | "good" | "warning";
}) {
    return (
        <span
            className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs ${tone === "good" ? "text-emerald-700 dark:text-emerald-400" : tone === "warning" ? "text-amber-700 dark:text-amber-400" : "text-kumo-subtle"}`}
        >
            <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-current"
            />
            {children}
        </span>
    );
}
