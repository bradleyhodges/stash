"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";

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
        <div className="mx-auto w-full max-w-[1280px] space-y-8 px-5 py-8 sm:px-8 lg:py-12">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                    <h1 className="font-semibold text-3xl tracking-tight">
                        {title}
                    </h1>
                    <p className="mt-2 text-kumo-subtle text-sm leading-6">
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
    items: { label: string; value: ReactNode; detail?: string }[];
}) {
    return (
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 border-kumo-line border-y py-6 lg:flex lg:justify-between">
            {items.map((item) => (
                <div key={item.label} className="min-w-0">
                    <dt className="text-kumo-subtle text-sm">{item.label}</dt>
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
}: {
    title: string;
    description?: string;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="font-semibold text-base">{title}</h2>
                    {description && (
                        <p className="mt-1 text-kumo-subtle text-sm">
                            {description}
                        </p>
                    )}
                </div>
                {actions}
            </div>
            {children}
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
