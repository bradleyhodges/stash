import {
    IconArrowUpRight,
    IconBuildingBank,
    IconChartLine,
    IconHome,
} from "@tabler/icons-react";
import Link from "next/link";
import { money } from "@/lib/wealth/format";
import type { WealthSummary } from "@/lib/wealth/types";
import styles from "./wealth-visuals.module.css";
import { Section } from "./workspace";

export function BalanceBreakdown({
    summary,
    accounts,
}: {
    summary: WealthSummary;
    accounts: number;
}) {
    const owned = summary.assets + summary.super;
    const assetsShare = owned > 0 ? (summary.assets / owned) * 100 : 0;
    return (
        <Section
            title="Behind your net worth"
            description={`${summary.incomplete ? "Known balances" : "Current recorded balances"} · AUD`}
            help="Assets and super make up what you own. Liabilities are subtracted to calculate net worth. These totals cover all records, not just the accounts shown below."
        >
            <p className="text-kumo-subtle text-xs">
                Assets + super − liabilities
            </p>
            <div
                className="flex h-3 overflow-hidden rounded-full bg-kumo-tint"
                aria-hidden="true"
            >
                {owned > 0 && (
                    <>
                        <span
                            className="bg-blue-500"
                            style={{ width: `${assetsShare}%` }}
                        />
                        <span className="flex-1 bg-violet-500" />
                    </>
                )}
            </div>
            <dl className="space-y-3 text-sm">
                {[
                    {
                        label: "Assets",
                        value: summary.assets,
                        color: "bg-blue-500",
                    },
                    {
                        label: "Superannuation",
                        value: summary.super,
                        color: "bg-violet-500",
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
                        <dt className="flex items-center gap-2 text-kumo-subtle">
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
            <div className="flex items-center justify-between border-kumo-line border-t pt-4 text-sm">
                <span className="font-medium">
                    {summary.incomplete ? "Known net worth" : "Net worth"}
                </span>
                <span className="font-semibold tabular-nums">
                    {money(summary.netWorth)}
                </span>
            </div>
            <div className="-mx-2 border-kumo-line border-t pt-2">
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
                        className={`${styles.rowLink} group flex min-h-14 items-center gap-3 rounded-lg px-2 py-3 focus-visible:outline-2 focus-visible:outline-primary`}
                    >
                        <item.icon
                            className="size-4 shrink-0 text-kumo-subtle"
                            aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                            <span className="block font-medium text-sm group-hover:text-primary">
                                {item.title}
                            </span>
                            <span className="mt-0.5 block text-kumo-subtle text-xs">
                                {item.detail}
                            </span>
                        </span>
                        <IconArrowUpRight
                            className="size-4 text-kumo-subtle"
                            aria-hidden="true"
                        />
                    </Link>
                ))}
            </div>
        </Section>
    );
}
