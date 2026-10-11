import { Frame, FramePanel } from "@repo/design-system/components/frame";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconBuildingBank,
    IconCaretDownFilled,
    IconCaretUpFilled,
    IconCoins,
    IconHome,
    IconLineDashed,
} from "@tabler/icons-react";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import type { Asset, Liability } from "@/lib/wealth/types";
import { BankLogo } from "../shared/bank-logo";
import { PropertyActions } from "./property-actions";
import { PropertyCoverDialog } from "./property-cover-dialog";
import { PropertyCoverImage } from "./property-cover-image";

export function PropertyAssetCard({
    asset,
    loans,
}: {
    asset: Asset;
    loans: Liability[];
}) {
    const change = asset.currentValue - asset.purchaseValue;
    const linkedLoans = asset.liabilityIds.map((id) =>
        loans.find((loan) => loan.id === id),
    );

    return (
        <Frame
            id={`${asset.kind}-${asset.id}`}
            tabIndex={-1}
            className="@container min-w-0 scroll-mt-6 rounded-lg bg-transparent p-0 target:ring-2 target:ring-primary data-linked-record:ring-2 data-linked-record:ring-primary"
        >
            <FramePanel className="flex h-full flex-col overflow-hidden rounded-md p-0 shadow-none">
                <div className="group/cover relative h-48 w-full overflow-hidden bg-muted sm:h-56">
                    {asset.coverPhotoUrl ? (
                        <PropertyCoverImage
                            src={asset.coverPhotoUrl}
                            name={asset.name}
                        />
                    ) : (
                        <div className="flex size-full items-center justify-center">
                            <IconHome
                                className="size-24 text-muted-foreground opacity-10"
                                aria-hidden="true"
                                strokeWidth={1}
                            />
                        </div>
                    )}

                    <div className="absolute inset-0 z-10 bg-gradient-to-t from-black/60 via-black/10" />

                    <div className="absolute inset-0 z-20 flex flex-col items-start justify-end gap-0.5 p-5 text-shadow-lg text-white">
                        <div className="flex flex-row items-center gap-2">
                            <h3
                                className={cn(
                                    "break-words font-semibold text-[20px]!",
                                    font.figtree.className,
                                )}
                            >
                                {asset.name}
                            </h3>
                        </div>
                    </div>

                    <div className="absolute inset-0 z-30 flex flex-col items-end justify-start gap-0.5 p-3">
                        <PropertyCoverDialog asset={asset} />
                    </div>
                </div>

                <dl className="grid @lg:grid-cols-3 grid-cols-2 items-end gap-x-5 gap-y-1">
                    <div className="@lg:col-span-1 col-span-2 px-5 py-5">
                        <dt className="text-muted-foreground text-sm">
                            Current value
                        </dt>

                        <dd className="mt-1 flex flex-col items-start gap-1 font-bold text-3xl tracking-tight">
                            <span>
                                {money(
                                    asset.currentValue,
                                    asset.currency,
                                    true,
                                )}
                            </span>

                            <div className="font-normal text-sm tracking-normal">
                                <dt className="sr-only">Value change</dt>
                                <dd
                                    className={cn(
                                        "mt-1 flex flex-row items-center gap-1 font-medium tabular-nums",
                                        change > 0
                                            ? "text-emerald-700 dark:text-emerald-400"
                                            : change < 0
                                              ? "text-red-700 dark:text-red-400"
                                              : "text-muted-foreground",
                                    )}
                                >
                                    <div
                                        className={cn(
                                            "flex flex-row items-center gap-0.5 rounded-full border bg-white py-0.5 pr-2 pl-1.5 font-bold text-white text-xs normal-nums dark:border-none",
                                            change > 0
                                                ? "border-[#93dfce] text-[#31a58a] dark:bg-[#203433] dark:text-[#31a58a]"
                                                : change < 0
                                                  ? "border-[#e1969e] text-[#a53034] dark:bg-[#361f2a] dark:text-[#a5274f]"
                                                  : "bg-muted-foreground/5 font-semibold! text-gray-500",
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
                                                      (change /
                                                          asset.purchaseValue) *
                                                          100,
                                                      2,
                                                  )}
                                        </span>
                                    </div>

                                    <span>
                                        {change > 0 ? "+" : ""}
                                        {money(change, asset.currency, true)}{" "}
                                        since purchase
                                    </span>
                                </dd>
                            </div>
                        </dd>
                    </div>
                </dl>

                {linkedLoans.length > 0 && (
                    <div className="border-kumo-line border-t px-5 py-4">
                        <h4 className="mb-2 font-bold text-sm">
                            Linked finance
                        </h4>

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

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-kumo-line border-t bg-kumo-tint/30 px-4 py-3">
                    <div className="flex flex-col gap-1 text-sm leading-none">
                        <span className="flex items-center gap-1">
                            {asset.liabilityIds.length ? (
                                <>
                                    <IconBuildingBank
                                        stroke={2}
                                        className="size-4 text-[#898989]/80"
                                    />
                                    {asset.liabilityIds.length} linked{" "}
                                    {asset.liabilityIds.length === 1
                                        ? "loan"
                                        : "loans"}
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

                    <PropertyActions asset={asset} loans={loans} />
                </div>
            </FramePanel>
        </Frame>
    );
}
