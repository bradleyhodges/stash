import {
    IconArrowUpRight,
    IconBuildingBank,
    IconChartLine,
    IconHome,
} from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { money } from "@/lib/wealth/format";
import type { WealthSummary } from "@/lib/wealth/types";
import {
    Section,
    SectionContent,
    SectionDescription,
    SectionHeader,
} from "../shared/section";
import styles from "../shared/visuals.module.css";

export function BalanceBreakdown({
    summary,
    accounts,
    heading,
}: {
    summary: WealthSummary;
    accounts: number;
    heading: ReactNode;
}) {
    const owned = summary.assets + summary.super;
    const assetsShare = owned > 0 ? (summary.assets / owned) * 100 : 0;
    return (
        <Section>
            <SectionHeader>
                <div>
                    {heading}
                    <SectionDescription>
                        {summary.incomplete
                            ? "Known balances"
                            : "Current recorded balances"}{" "}
                        · AUD
                    </SectionDescription>
                </div>
            </SectionHeader>
            <SectionContent>
                <p className="text-kumo-subtle text-sm">
                    Assets + super − liabilities
                </p>
                <div
                    className="bg-kumo-tint flex h-3 overflow-hidden rounded-full"
                    aria-hidden="true"
                >
                    {owned > 0 && (
                        <>
                            <span
                                className="bg-primary"
                                style={{ width: `${assetsShare}%` }}
                            />
                            <span className="flex-1 bg-teal-500" />
                        </>
                    )}
                </div>
                <dl className="space-y-3 text-sm">
                    {[
                        {
                            label: "Assets",
                            value: summary.assets,
                            color: "bg-primary",
                        },
                        {
                            label: "Superannuation",
                            value: summary.super,
                            color: "bg-teal-500",
                        },
                        {
                            label: "Less liabilities",
                            value: summary.liabilities,
                            color: "bg-amber-500",
                        },
                    ].map((item) => (
                        <div
                            key={item.label}
                            className="flex items-center justify-between gap-4"
                        >
                            <dt className="text-kumo-subtle flex items-center gap-2">
                                <span
                                    className={`size-2 rounded-full ${item.color}`}
                                    aria-hidden="true"
                                />
                                {item.label}
                            </dt>
                            <dd className="font-medium tabular-nums">
                                {money(item.value)}
                            </dd>
                        </div>
                    ))}
                </dl>
                <div className="border-kumo-line flex items-center justify-between border-t pt-4 text-sm">
                    <span className="font-medium">
                        {summary.incomplete ? "Known net worth" : "Net worth"}
                    </span>
                    <span className="font-semibold tabular-nums">
                        {money(summary.netWorth)}
                    </span>
                </div>
                <div className="border-kumo-line -mx-2 border-t pt-2">
                    {[
                        {
                            href: "/accounts",
                            icon: IconBuildingBank,
                            title: "Connected accounts",
                            detail: `${accounts} accounts to review`,
                        },
                        {
                            href: "/property",
                            icon: IconHome,
                            title: "Property & assets",
                            detail: "Values and linked finance",
                        },
                        {
                            href: "/planning",
                            icon: IconChartLine,
                            title: "Explore a scenario",
                            detail: "Salary, loans and financial independence",
                        },
                    ].map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={`${styles.rowLink} group focus-visible:outline-primary flex min-h-14 items-center gap-3 rounded-lg px-2 py-3 focus-visible:outline-2`}
                        >
                            <item.icon
                                className="text-kumo-subtle size-4 shrink-0"
                                aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1">
                                <span className="group-hover:text-primary block text-sm font-medium dark:group-hover:text-blue-300">
                                    {item.title}
                                </span>
                                <span className="text-kumo-subtle mt-0.5 block text-sm">
                                    {item.detail}
                                </span>
                            </span>
                            <IconArrowUpRight
                                className="text-kumo-subtle size-4"
                                aria-hidden="true"
                            />
                        </Link>
                    ))}
                </div>
            </SectionContent>
        </Section>
    );
}
