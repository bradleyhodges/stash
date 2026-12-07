import dayjs from "@repo/dayjs";
import { Badge } from "@repo/design-system/components/badge";
import { Separator } from "@repo/design-system/components/separator";
import { cn } from "@repo/design-system/lib/utils";
import { IconChevronDown } from "@tabler/icons-react";
import type { CSSProperties, ReactElement } from "react";
import { accountHealth } from "@/lib/wealth/account-view";
import type { BankAccount } from "@/lib/wealth/types";
import { BankLogo } from "../shared/bank-logo";
import { AccountRow } from "./row";

const ACCOUNT_GRID_STYLE = {
    "--cols-wide":
        "minmax(220px,1.4fr) minmax(120px,180px) minmax(120px,180px) minmax(120px,180px) minmax(140px,200px)",
    "--row-h": "3rem",
    "--cols-narrow": "minmax(0,1fr) auto",
} as CSSProperties;

interface AccountGroupProps {
    institution: string;
    accounts: BankAccount[];
    collapsed: boolean;
    onToggle: () => void;
    preferredCurrency?: string | null;
}

/** Shows balance freshness for an institution and its collapsible account list. */
export const AccountGroup = ({
    institution,
    accounts,
    collapsed,
    onToggle,
    preferredCurrency,
}: AccountGroupProps): ReactElement => {
    const allFresh = accounts.every(
        (account) => accountHealth(account) === "recent",
    );

    // Use the newest valid observation without treating unobserved accounts as current
    const mostRecentObservedAt = accounts.reduce<number | null>(
        (latest, account) => {
            const observedAt = Date.parse(account.observedAt ?? "");

            return Number.isFinite(observedAt)
                ? Math.max(latest ?? observedAt, observedAt)
                : latest;
        },
        null,
    );

    return (
        <div className="group/account-group w-full last:data-[slot=table]:mb-0!">
            <div className="w-full" data-slot="trigger">
                <button
                    type="button"
                    aria-expanded={!collapsed}
                    onClick={onToggle}
                    className="group flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-transparent px-3 py-3 text-left transition-colors hover:border-primary/10 hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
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

                        <span className="text-base font-medium">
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
                                        "relative inline-flex size-1.5 rounded-full",
                                        allFresh
                                            ? "bg-green-500"
                                            : "bg-orange-500",
                                    )}
                                />
                            </span>

                            <span className="text-xs leading-none font-medium">
                                {allFresh ? "Connected" : "Out of sync"}
                            </span>
                        </Badge>
                    </div>

                    <div className="ml-auto flex items-center justify-end gap-3">
                        <span className="text-base font-normal text-kumo-subtle">
                            Last updated:{" "}
                            {mostRecentObservedAt === null
                                ? "Unknown"
                                : shortRelativeSuffix(
                                      dayjs().to(dayjs(mostRecentObservedAt)),
                                  )}
                        </span>

                        <IconChevronDown
                            className={cn(
                                "size-5 shrink-0 text-kumo-subtle transition-transform duration-200",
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
                    className="mt-1 mb-6 w-full rounded-lg border border-kumo-line bg-kumo-tint/50 [--cols:var(--cols-narrow)] group-last/account-group:mb-0! xl:[--cols:var(--cols-wide)]"
                    style={ACCOUNT_GRID_STYLE}
                >
                    <div className="m-px grid w-full grid-cols-(--cols) items-center gap-2 py-2.5 pr-14 pl-4 text-base font-semibold text-kumo-subtle xl:gap-6">
                        <span>Account</span>

                        <span className="hidden xl:block">Number</span>

                        <span className="hidden xl:block">Type</span>

                        <span className="hidden xl:block">Account status</span>

                        <span className="pr-5 text-right">Balance</span>
                    </div>

                    <div className="w-full rounded-lg border border-kumo-line bg-kumo-base">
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
};

const shortRelativeSuffix = (value: string): string => {
    return value
        .replace(/ seconds?/, "s")
        .replace(/ minutes?/, "m")
        .replace(/ hours?/, "h")
        .replace(/ days?/, "d")
        .replace(/ weeks?/, "w")
        .replace(/ months?/, "mo")
        .replace(/ years?/, "y");
};
