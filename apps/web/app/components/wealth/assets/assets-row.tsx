import { capitalFirstChar, cn } from "@repo/design-system/lib/utils";
import {
    IconCaretDownFilled,
    IconCaretUpFilled,
    IconLineDashed,
    IconLink,
    IconTreasureChest,
} from "@tabler/icons-react";

import { money, percent } from "@/lib/wealth/format";
import type { Liability, OtherAsset, WealthState } from "@/lib/wealth/types";

import { IconBullion } from "../../svg/icon-bullion";
import styles from "../accounts/account-row.module.css";
import { BankLogo } from "../shared/bank-logo";
import { OtherAssetActions } from "./other-asset-actions";

export function AssetsRow({
    asset,
    liabilities,
}: {
    asset: OtherAsset;
    liabilities: WealthState["liabilities"];
}) {
    const change = asset.currentValue - asset.purchaseValue;
    const linkedLoans =
        asset?.liabilityIds?.length > 0
            ? asset.liabilityIds.map((id: string) =>
                  liabilities.find((loan: Liability) => loan.id === id),
              )
            : [];
    const changeColor = cn(
        change > 0
            ? "text-emerald-700 dark:text-emerald-400"
            : change < 0
              ? "text-red-700 dark:text-red-400"
              : "text-muted-foreground",
    );

    return (
        <div className="relative border-b border-b-kumo-line/60 last:border-0">
            <div
                className={cn(
                    "group text-body relative isolate grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 px-4 py-2 text-base transition-colors xl:gap-6",
                    styles.row,
                )}
            >
                <span className="space-1.5 flex min-w-0 flex-col">
                    <span className="font-medium wrap-break-word">
                        {asset.name}
                    </span>
                </span>

                <span className="flex items-center gap-1 leading-none font-medium">
                    {["gold", "silver", "platinum"].includes(
                        asset.other.type,
                    ) ? (
                        <IconBullion
                            className={cn(
                                "size-5",
                                asset.other.type === "gold"
                                    ? "text-[#e5b413]"
                                    : asset.other.type === "silver"
                                      ? "text-[#909286]"
                                      : "text-[#716c67]",
                            )}
                        />
                    ) : (
                        <IconTreasureChest stroke={2} className="size-5" />
                    )}

                    <span className="truncate text-ellipsis">
                        {capitalFirstChar(asset.other.type)}
                    </span>
                </span>

                <AssetLoanIdentity asset={asset} linkedLoans={linkedLoans} />
                <span className="hidden text-kumo-subtle xl:block">
                    {money(asset.purchaseValue, asset.currency)}
                </span>

                <span className="flex w-full flex-row items-center justify-between gap-2">
                    <span className="flex flex-row items-center gap-1">
                        <span>{money(asset.currentValue, asset.currency)}</span>
                        <span
                            className={cn(
                                "flex flex-wrap items-center gap-1 text-sm font-medium normal-nums",
                                changeColor,
                            )}
                        >
                            ({change > 0 ? "+" : ""}
                            {money(change, asset.currency)})
                        </span>
                    </span>

                    <span
                        className={cn(
                            "flex flex-row items-center gap-0.5 rounded-full border py-0.5 pr-2 pl-1.5 text-xs font-semibold normal-nums",
                            changeColor,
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
                            <IconLineDashed
                                className="size-4"
                                aria-hidden="true"
                            />
                        )}

                        <span>
                            {asset.purchaseValue <= 0
                                ? "No purchase value"
                                : change === 0
                                  ? "No change"
                                  : percent(
                                        (change / asset.purchaseValue) * 100,
                                        2,
                                    )}
                        </span>
                    </span>
                </span>

                <div className="flex justify-end gap-1">
                    <OtherAssetActions asset={asset} loans={liabilities} />
                </div>
            </div>
        </div>
    );
}

function AssetLoanIdentity({
    asset,
    linkedLoans,
}: {
    asset: OtherAsset;
    linkedLoans: (Liability | undefined)[];
}) {
    return (
        <span className="hidden font-medium xl:block">
            {asset?.liabilityIds?.length > 0 ? (
                asset?.liabilityIds?.length === 1 ? (
                    <div className="flex max-w-fit grow-0 items-center gap-2">
                        <div className="relative size-7 shrink-0 grow-0">
                            <BankLogo
                                src={linkedLoans[0]?.bankLogo}
                                containerClassName="rounded-full z-5 relative"
                                className="size-5 rounded-full"
                            />

                            <div className="absolute -right-0.75 -bottom-0.75 z-10 size-4">
                                <IconLink
                                    stroke={8}
                                    className="absolute top-0 left-0 z-0 size-4 text-white"
                                />
                                <IconLink
                                    stroke={2}
                                    className="absolute top-0 left-0 z-5 size-4 text-green-600"
                                />
                            </div>
                        </div>

                        <span className="truncate text-ellipsis">
                            {linkedLoans[0]?.name ?? "Linked loan"}
                        </span>
                    </div>
                ) : (
                    <div className="flex max-w-fit grow-0 items-center gap-2">
                        <div className="[data-slot='bank-logo']:not(:first-child):-ml-3.5 relative h-7 w-auto shrink-0 grow-0">
                            {asset?.liabilityIds?.map((liabilityId, index) => (
                                <BankLogo
                                    key={liabilityId}
                                    src={
                                        linkedLoans?.find(
                                            (loan: Liability | undefined) =>
                                                loan?.id === liabilityId,
                                        )?.bankLogo
                                    }
                                    containerClassName="rounded-full size-7 relative"
                                    className="size-5 rounded-full"
                                    style={{
                                        zIndex: index + 1,
                                    }}
                                />
                            ))}

                            <div className="absolute -right-0.75 -bottom-0.75 z-10 size-4">
                                <IconLink
                                    stroke={8}
                                    className="absolute top-0 left-0 z-0 size-4 text-white"
                                />
                                <IconLink
                                    stroke={2}
                                    className="absolute top-0 left-0 z-5 size-4 text-green-600"
                                />
                            </div>
                        </div>

                        <span className="truncate text-ellipsis">
                            Multiple loans
                        </span>
                    </div>
                )
            ) : (
                <span className="inline-flex items-center gap-1 truncate text-xs text-ellipsis whitespace-nowrap text-kumo-subtle">
                    No linked finance
                </span>
            )}
        </span>
    );
}
