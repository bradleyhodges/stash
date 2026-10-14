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
                    "group relative isolate grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-2 px-4 py-2 text-base text-body transition-colors xl:gap-6",
                    styles.row,
                )}
            >
                <span className="space-1.5 flex min-w-0 flex-col">
                    <span className="wrap-break-word font-medium">
                        {asset.name}
                    </span>
                </span>

                <span className="flex items-center gap-1 font-medium leading-none">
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
                                <div className="relative h-7 w-auto shrink-0 grow-0 [data-slot='bank-logo']:not(:first-child):-ml-3.5">
                                    {asset?.liabilityIds?.map(
                                        (liabilityId, index) => (
                                            <BankLogo
                                                key={liabilityId}
                                                src={
                                                    linkedLoans?.find(
                                                        (
                                                            loan:
                                                                | Liability
                                                                | undefined,
                                                        ) =>
                                                            loan?.id ===
                                                            liabilityId,
                                                    )?.bankLogo
                                                }
                                                containerClassName="rounded-full size-7 relative"
                                                className="size-5 rounded-full"
                                                style={
                                                    {
                                                        zIndex: index + 1,
                                                    } as React.CSSProperties
                                                }
                                            />
                                        ),
                                    )}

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
                        <span className="inline-flex items-center gap-1 truncate text-ellipsis whitespace-nowrap text-kumo-subtle text-xs">
                            No linked finance
                        </span>
                    )}
                </span>

                <span className="hidden text-kumo-subtle xl:block">
                    {money(asset.purchaseValue, asset.currency)}
                </span>

                <span className="flex w-full flex-row items-center justify-between gap-2">
                    <span className="flex flex-row items-center gap-1">
                        <span>{money(asset.currentValue, asset.currency)}</span>
                        <span
                            className={cn(
                                "flex flex-wrap items-center gap-1 font-medium text-sm normal-nums",
                                changeColor,
                            )}
                        >
                            ({change > 0 ? "+" : ""}
                            {money(change, asset.currency)})
                        </span>
                    </span>

                    <span
                        className={cn(
                            "flex flex-row items-center gap-0.5 rounded-full border py-0.5 pr-2 pl-1.5 font-semibold text-xs normal-nums",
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
                            {change === 0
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
