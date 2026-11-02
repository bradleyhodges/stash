import { cn } from "@repo/design-system/lib/utils";
import {
    IconBuildingBank,
    IconCaretDownFilled,
    IconCaretUpFilled,
    IconCoins,
    IconLineDashed,
} from "@tabler/icons-react";
import type { ReactNode } from "react";

import { dateLabel, money, percent } from "@/lib/wealth/format";
import type { Asset, Liability } from "@/lib/wealth/types";

import { BankLogo } from "../shared/bank-logo";

export function AssetValueSummary({ asset }: { asset: Asset }) {
    const change = asset.currentValue - asset.purchaseValue;

    return (
        <dl className="px-5 py-5">
            <dt className="text-sm text-muted-foreground">Current value</dt>

            <dd className="mt-1 text-3xl font-bold tracking-tight tabular-nums">
                {money(asset.currentValue, asset.currency, true)}
            </dd>
            <dt className="sr-only">Value change</dt>
            <dd
                className={cn(
                    "mt-2 flex flex-wrap items-center gap-1 text-sm font-medium normal-nums",
                    change > 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : change < 0
                          ? "text-red-700 dark:text-red-400"
                          : "text-muted-foreground",
                )}
            >
                <div
                    className={cn(
                        "flex flex-row items-center gap-0.5 rounded-full border py-0.5 pr-2 pl-1.5 text-xs font-semibold normal-nums",
                        change > 0
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                            : change < 0
                              ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300"
                              : "border-border bg-muted text-muted-foreground",
                    )}
                >
                    {change > 0 ? (
                        <IconCaretUpFilled
                            className="size-4"
                            aria-hidden="true"
                        />
                    ) : change < 0 ? (
                        <IconCaretDownFilled
                            className="size-4"
                            aria-hidden="true"
                        />
                    ) : (
                        <IconLineDashed className="size-4" aria-hidden="true" />
                    )}

                    <span>
                        {change === 0
                            ? "No change"
                            : asset.purchaseValue > 0
                              ? percent((change / asset.purchaseValue) * 100, 2)
                              : "No purchase value"}
                    </span>
                </div>

                <span>
                    {change > 0 ? "+" : ""}
                    {money(change, asset.currency, true)} since purchase
                </span>
            </dd>
        </dl>
    );
}

export function AssetLinkedFinance({
    asset,
    loans,
}: {
    asset: Asset;
    loans: Liability[];
}) {
    const linkedLoans = asset.liabilityIds.map((id) =>
        loans.find((loan) => loan.id === id),
    );

    return (
        <>
            {linkedLoans.length > 0 && (
                <div className="border-t border-kumo-line px-5 py-4">
                    <h4 className="mb-2 text-sm font-bold">Linked finance</h4>

                    <ul className="divide-y divide-kumo-line">
                        {linkedLoans.map((loan, index) => (
                            <li
                                key={asset.liabilityIds[index]}
                                className="flex flex-col py-2 text-sm"
                            >
                                <div className="flex w-full min-w-0 flex-row items-center justify-between">
                                    <span className="flex items-center gap-1.5 font-medium">
                                        <BankLogo
                                            src={loan?.bankLogo}
                                            containerClassName="size-6 rounded-full"
                                            className="size-5 rounded-full"
                                        />
                                        {loan?.name ?? "Linked loan"}
                                    </span>

                                    <span className="shrink-0 tabular-nums">
                                        {loan
                                            ? money(
                                                  loan.effectiveBalance,
                                                  loan.currency,
                                              )
                                            : "—"}
                                    </span>
                                </div>

                                <span className="-mt-0.5 ml-7.5 text-muted-foreground">
                                    {loan
                                        ? `${percent(loan.interestRate)} p.a.`
                                        : "Open the editor to load this loan"}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </>
    );
}

export function AssetValueFooter({
    asset,
    children,
}: {
    asset: Asset;
    children: ReactNode;
}) {
    return (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-kumo-line bg-kumo-tint/30 px-4 py-3">
            <div className="flex flex-col gap-1 text-sm leading-none">
                <span className="flex items-center gap-1">
                    {asset.liabilityIds.length ? (
                        <>
                            <IconBuildingBank
                                stroke={2}
                                className="size-4 text-[#898989]/80"
                            />
                            {asset.liabilityIds.length} linked{" "}
                            {asset.liabilityIds.length === 1 ? "loan" : "loans"}
                        </>
                    ) : (
                        <>
                            <IconCoins
                                stroke={2}
                                className="size-4 text-[#898989]/80"
                            />
                            Owned outright
                        </>
                    )}
                </span>

                <span className="text-muted-foreground">
                    Value last updated: {dateLabel(asset.valuationDate)}
                </span>
            </div>

            {children}
        </div>
    );
}
