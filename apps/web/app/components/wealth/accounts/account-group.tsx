import { Badge } from "@repo/design-system/components/badge";
import { Separator } from "@repo/design-system/components/separator";
import { cn } from "@repo/design-system/lib/utils";
import { IconChevronDown } from "@tabler/icons-react";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import type { CSSProperties } from "react";
import { accountHealth } from "@/lib/wealth/account-view";
import type { BankAccount } from "@/lib/wealth/types";
import { BankLogo } from "../shared/bank-logo";
import { AccountRow } from "./account-row";

dayjs.extend(relativeTime);

interface AccountGroupProps {
    institution: string;
    accounts: BankAccount[];
    collapsed: boolean;
    onToggle: () => void;
    preferredCurrency?: string | null;
}

export function AccountGroup({
    institution,
    accounts,
    collapsed,
    onToggle,
    preferredCurrency,
}: AccountGroupProps) {
    const allFresh = accounts.every(
        (account) => accountHealth(account) === "recent",
    );
    const mostRecentObservedAt = accounts.reduce(
        (max, account) =>
            Math.max(max, new Date(account.observedAt ?? "").getTime()),
        0,
    );
    return (
        <div className="w-full last:data-[slot=table]:mb-0">
            <div className="w-full" data-slot="trigger">
                <button
                    type="button"
                    aria-expanded={!collapsed}
                    onClick={onToggle}
                    className="group flex w-full items-center justify-between gap-3 rounded-lg border border-transparent px-3 py-3 text-left transition-all hover:border-primary/10 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
                >
                    <div className="flex items-center gap-3">
                        <BankLogo
                            containerClassName="rounded-full p-1.5 bg-white size-7 border-gray-300/60"
                            className="size-5 rounded-full"
                            useDomainIcon={true}
                            src={
                                accounts.find(
                                    (account) => account.institutionLogo,
                                )?.institutionLogo
                            }
                        />
                        <span className="font-medium text-base transition-all group-hover:text-primary">
                            {institution}
                        </span>
                        <Badge
                            className={cn(
                                "flex items-center gap-1.5",
                                allFresh
                                    ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                                    : "bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300",
                            )}
                        >
                            <span className="relative flex size-1.5">
                                <span
                                    className={cn(
                                        "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
                                        allFresh
                                            ? "bg-green-400"
                                            : "bg-orange-400",
                                    )}
                                />
                                <span
                                    className={cn(
                                        "relative inline-flex size-1.5 rounded-full",
                                        allFresh
                                            ? "bg-green-500"
                                            : "bg-orange-500",
                                    )}
                                />
                            </span>
                            <span className="font-medium text-xs leading-none">
                                {allFresh ? "Connected" : "Out of sync"}
                            </span>
                        </Badge>
                    </div>
                    <div className="ml-auto flex items-center justify-end gap-3">
                        <span className="font-normal text-base text-kumo-subtle">
                            Last updated:{" "}
                            {shortRelativeSuffix(
                                dayjs().to(dayjs(mostRecentObservedAt)),
                            )}
                        </span>
                        <IconChevronDown
                            className={cn(
                                "size-5 shrink-0 text-kumo-subtle transition-all duration-200 group-hover:text-primary",
                                collapsed && "-rotate-90",
                            )}
                            aria-hidden="true"
                        />
                    </div>
                </button>
            </div>
            {!collapsed ? (
                <div
                    data-slot="table"
                    className="mt-1 mb-6 w-full rounded-lg border border-kumo-line bg-kumo-tint/50 [--cols:var(--cols-narrow)] md:min-w-(--grid-min-w) md:[--cols:var(--cols-wide)]"
                    style={
                        {
                            "--grid-min-w": "840px",
                            "--cols-wide":
                                "minmax(220px,1.4fr) minmax(120px,180px) minmax(120px,180px) minmax(120px,180px) minmax(140px,200px)",
                            "--row-h": "3rem",
                            "--cols-narrow": "minmax(210px,1fr)",
                        } as CSSProperties
                    }
                >
                    <div className="m-px grid w-full grid-cols-(--cols) flex-row items-center gap-3 px-4 py-2.5 font-semibold text-[#1f293799] text-base xl:gap-6">
                        <span>Account</span>
                        <span>Number</span>
                        <span>Type</span>
                        <span>Account status</span>
                        <span className="text-right">Balance</span>
                    </div>
                    <div className="w-full rounded-lg border border-kumo-line bg-white">
                        {accounts.map((account) => (
                            <AccountRow
                                key={account.id}
                                account={account}
                                preferredCurrency={preferredCurrency}
                            />
                        ))}
                    </div>
                </div>
            ) : (
                <Separator className="my-1 w-full opacity-50" />
            )}
        </div>
    );
}

function shortRelativeSuffix(value: string) {
    return value
        .replace(/ seconds?/, "s")
        .replace(/ minutes?/, "m")
        .replace(/ hours?/, "h")
        .replace(/ days?/, "d")
        .replace(/ weeks?/, "w")
        .replace(/ months?/, "mo")
        .replace(/ years?/, "y");
}
