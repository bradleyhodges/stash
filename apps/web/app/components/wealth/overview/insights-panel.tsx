import { cn } from "@repo/design-system/lib/utils";
import {
    IconCalendarDue,
    IconChartBar,
    IconChartLine,
    IconCircleCheck,
    IconPercentage,
    IconPigMoney,
    IconRefreshAlert,
    IconTarget,
    IconTrendingDown,
    IconTrendingUp,
    type TablerIcon,
} from "@tabler/icons-react";

import type { Insight, InsightKind, InsightTone } from "@/lib/wealth/overview";

import { InfoPopover } from "../shared/info-popover";
import {
    Section,
    SectionContent,
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../shared/section";
import { TextLink } from "../shared/text-link";
import { toneStyles } from "../shared/visual-tones";
import { PanelSkeleton } from "./panel-state";

const TONE_BADGE: Record<InsightTone, string> = {
    attention: toneStyles.amber.badge,
    positive: toneStyles.green.badge,
    neutral: toneStyles.blue.badge,
};

const TONE_LABEL: Record<InsightTone, string> = {
    attention: "Needs attention",
    positive: "Good news",
    neutral: "Note",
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

/**
 * Lists the few observations that most deserve attention.
 *
 * @param props.insights - Prioritised insights; null while sources load.
 */
export const InsightsPanel = ({ insights }: { insights: Insight[] | null }) => (
    <Section className="h-full [&>[data-slot=frame]]:h-full">
        <SectionHeader>
            <div>
                <div className="flex items-center gap-0.5">
                    <SectionTitle>Worth a look</SectionTitle>
                    <InfoPopover title="Worth a look">
                        Observations drawn from your saved balances, bank
                        activity, plan and goals. They describe what the records
                        show; they are not financial advice. Items needing
                        attention are listed first.
                    </InfoPopover>
                </div>
                <SectionDescription>
                    What stands out in your records right now
                </SectionDescription>
            </div>
        </SectionHeader>

        <SectionContent className="flex-1 p-0 sm:p-0">
            {insights === null ? (
                <PanelSkeleton
                    label="Looking for insights"
                    rows={4}
                    className="p-4 sm:p-5"
                />
            ) : insights.length === 0 ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
                    <span
                        className={cn("rounded-xl p-3", toneStyles.green.badge)}
                    >
                        <IconCircleCheck
                            className="size-6"
                            aria-hidden="true"
                        />
                    </span>
                    <p className="font-medium">Nothing stands out right now</p>
                    <p className="max-w-xs text-sm leading-5 text-kumo-subtle">
                        When spending, bills, goals or balances change in a way
                        worth knowing about, it will be noted here.
                    </p>
                </div>
            ) : (
                <ul className="divide-y divide-kumo-line">
                    {insights.map((insight) => {
                        const Icon = insightIcon(insight);

                        return (
                            <li
                                key={insight.id}
                                className="flex gap-3 px-4 py-4 sm:px-5"
                            >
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
                                <div className="min-w-0 space-y-1">
                                    <p className="font-medium">
                                        {insight.title}
                                    </p>
                                    <p className="text-sm leading-5 text-kumo-subtle">
                                        {insight.detail}
                                    </p>
                                    <TextLink
                                        href={insight.href}
                                        className="inline-flex min-h-8 items-center"
                                    >
                                        {insight.action}
                                    </TextLink>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </SectionContent>
    </Section>
);
