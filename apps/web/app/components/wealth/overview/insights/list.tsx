"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowRight,
    IconCalendarDue,
    IconChartBar,
    IconChartLine,
    IconPercentage,
    IconPigMoney,
    IconRefreshAlert,
    IconTarget,
    IconTrendingDown,
    IconTrendingUp,
    type TablerIcon,
} from "@tabler/icons-react";
import { m } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import type { Insight, InsightKind, InsightTone } from "@/lib/wealth/overview";
import { toneStyles } from "../../shared/visual-tones";

import { LazyPresence } from "@/app/components/lazy-presence";

const TONE_BADGE: Record<InsightTone, string> = {
    attention: toneStyles.amber.badge,
    positive: toneStyles.green.badge,
    neutral: toneStyles.blue.badge,
};
const _TONE_BORDER: Record<InsightTone, string> = {
    attention: toneStyles.amber.border,
    positive: toneStyles.green.border,
    neutral: toneStyles.blue.border,
};

const TONE_LABEL: Record<InsightTone, string> = {
    attention: "Needs attention",
    positive: "Good news",
    neutral: "Note",
};

export const InsightsList = ({ insights }: { insights: Insight[] }) => {
    const [isHovered, setIsHovered] = useState(false);

    return (
        <ul
            className="relative w-full p-1"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onFocus={() => setIsHovered(true)}
            onBlur={() => setIsHovered(false)}
        >
            <LazyPresence>
                {insights.map((insight, index) => {
                    const Icon = insightIcon(insight);

                    return (
                        <m.li
                            key={insight.id}
                            animate={{
                                height: isHovered ? "auto" : 76,
                                marginTop: isHovered
                                    ? index > 0
                                        ? 6
                                        : 0
                                    : index > 0
                                      ? -(76 - (insights.length - index) * 12)
                                      : 0,
                                transform: isHovered
                                    ? "scale(1)"
                                    : index > 0
                                      ? `scale(${1 - (index + 1) * 0.02})`
                                      : "scale(1)",
                                opacity: isHovered
                                    ? 1
                                    : index > 0
                                      ? 1 - (index + 1) * 0.1
                                      : 1,
                                filter: isHovered
                                    ? "blur(0px)"
                                    : index > 0
                                      ? `blur(${(insights.length - index) * 1}px)`
                                      : "blur(0px)",
                            }}
                            transition={{ duration: 0.2, ease: "easeInOut" }}
                            className={cn(
                                "relative flex flex-col overflow-hidden rounded-xl border border-kumo-line bg-white/90 px-3 py-2.5 shadow-lg backdrop-blur-sm",
                                isHovered
                                    ? "h-auto shadow-transparent"
                                    : "shadow-gray-300/20",
                            )}
                            style={{
                                zIndex:
                                    index === 0 ? 20 : insights.length - index,
                            }}
                        >
                            <div className="flex flex-row gap-2.5">
                                <span
                                    className={cn(
                                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg",
                                        TONE_BADGE[insight.tone],
                                    )}
                                >
                                    <Icon
                                        className="size-4"
                                        aria-hidden={true}
                                    />
                                    <span className="sr-only">
                                        {TONE_LABEL[insight.tone]}
                                    </span>
                                </span>

                                <div
                                    className={cn(
                                        "w-full min-w-0 space-y-1 truncate text-ellipsis",
                                        index === 0 &&
                                            !isHovered &&
                                            "line-clamp-3",
                                    )}
                                >
                                    <p className="text-base leading-4.5 font-semibold">
                                        {insight.title}
                                    </p>

                                    <p className="text-sm leading-4.25 text-kumo-subtle">
                                        {insight.detail}
                                    </p>
                                </div>
                            </div>

                            <Link href={insight.href}>
                                <Button
                                    variant="ghost"
                                    className={cn(
                                        "group/button mt-2.5 inline-flex min-h-8 w-full items-center justify-center gap-1 bg-accent text-center text-primary! hover:bg-primary/10",
                                    )}
                                >
                                    {insight.action}
                                    <IconArrowRight
                                        stroke={3}
                                        className="size-4 opacity-30 transition-[opacity,translate] duration-200 group-hover/button:translate-x-0.5 group-hover/button:opacity-100"
                                    />
                                </Button>
                            </Link>
                        </m.li>
                    );
                })}
            </LazyPresence>
        </ul>
    );
};

/**
 * Chooses the icon that names an insight's subject.
 *
 * The icon carries the subject while the tinted chip carries the tone, so
 * neither depends on colour alone.
 *
 * @param insight - The insight to illustrate.
 * @returns The icon component.
 */
const insightIcon = (insight: Insight): TablerIcon => {
    const icons: Record<InsightKind, TablerIcon> = {
        bills: IconCalendarDue,
        savings: IconPigMoney,
        pace: insight.tone === "positive" ? IconTrendingDown : IconTrendingUp,
        category: IconChartBar,
        goal: IconTarget,
        accounts: IconRefreshAlert,
        peak: IconChartLine,
        debt: IconPercentage,
    };

    return icons[insight.kind];
};
