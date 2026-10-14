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

                    <div className="absolute inset-0 z-10 bg-linear-to-t from-black/60 via-black/10" />

                    <div className="absolute inset-0 z-20 flex flex-col items-start justify-end gap-0.5 p-5 text-shadow-lg text-white">
                        <div className="flex flex-row items-center gap-2">
                            <h3
                                className={cn(
                                    "wrap-break-word font-semibold text-[20px]!",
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

                <dl className="px-5 py-5">
                    <dt className="text-muted-foreground text-sm">
                        Current value
                    </dt>

                    <dd className="mt-1 font-bold text-3xl tabular-nums tracking-tight">
                        {money(asset.currentValue, asset.currency, true)}
                    </dd>
                    <dt className="sr-only">Value change</dt>
                    <dd
                        className={cn(
                            "mt-2 flex flex-wrap items-center gap-1 font-medium text-sm normal-nums",
                            change > 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : change < 0
                                  ? "text-red-700 dark:text-red-400"
                                  : "text-muted-foreground",
                        )}
                    >
                        <div
                            className={cn(
                                "flex flex-row items-center gap-0.5 rounded-full border py-0.5 pr-2 pl-1.5 font-semibold text-xs normal-nums",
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
                        </div>

                        <span>
                            {change > 0 ? "+" : ""}
                            {money(change, asset.currency, true)} since purchase
                        </span>
                    </dd>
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
