import { Badge } from "@repo/design-system/components/badge";
import { Frame, FramePanel } from "@repo/design-system/components/frame";
import { Separator } from "@repo/design-system/components/separator";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconBuildingBank,
    IconCaretDownFilled,
    IconCaretUpFilled,
    IconCoins,
    IconHammer,
    IconLineDashed,
    IconRecycle,
    IconSparkles,
    IconThumbDown,
    IconThumbUp,
    IconTrash,
} from "@tabler/icons-react";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import type { Liability, VehicleAsset } from "@/lib/wealth/types";
import { BankLogo } from "../shared/bank-logo";
import { VehicleActions } from "./vehicle-actions";
import { VehicleImage } from "./vehicle-image";

const CONDITION_LABELS = {
    10: "New",
    9: "Pristine",
    8: "Excellent",
    7: "Very Good",
    6: "Good",
    5: "Fair",
    4: "Poor",
    3: "Very Poor",
    2: "Salvage",
    1: "Junk",
};
const _CONDITION_KEYS = Object.fromEntries(
    Object.entries(CONDITION_LABELS).map(([key, value]) => [
        key,
        value.toLowerCase()?.replaceAll(" ", "_"),
    ]),
);
const CONDITION_ICONS = {
    10: <IconSparkles stroke={2} />,
    9: <IconSparkles stroke={2} />,
    8: <IconSparkles stroke={2} />,
    7: <IconThumbUp stroke={2} />,
    6: <IconThumbUp stroke={2} />,
    5: <IconThumbUp stroke={2} />,
    4: <IconThumbDown stroke={2} />,
    3: <IconHammer stroke={2} />,
    2: <IconRecycle stroke={2} />,
    1: <IconTrash stroke={2} />,
};
const CONDITION_COLORS = {
    10: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    9: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    8: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    7: "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300",
    6: "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300",
    5: "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
    4: "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
    3: "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
    2: "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
    1: "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
};

export function VehicleAssetCard({
    asset,
    loans,
}: {
    asset: VehicleAsset;
    loans: Liability[];
}) {
    const change = asset.currentValue - asset.purchaseValue;
    const linkedLoans = asset.liabilityIds.map((id: string) =>
        loans.find((loan: Liability) => loan.id === id),
    );

    return (
        <Frame
            id={`${asset.kind}-${asset.id}`}
            tabIndex={-1}
            className="@container min-w-0 scroll-mt-6 rounded-lg bg-transparent p-0 target:ring-2 target:ring-primary data-linked-record:ring-2 data-linked-record:ring-primary"
        >
            <FramePanel className="flex h-full flex-col overflow-hidden rounded-md p-0 shadow-none">
                <div className="flex items-center gap-3 bg-kumo-tint/50 p-3">
                    {asset.vehicle.image && (
                        <div className="h-14 w-22 rounded-xl p-2 lg:size-32 lg:h-22">
                            <VehicleImage
                                src={asset.vehicle.image}
                                name={asset.name}
                                containerClassName="size-full sm:h-full"
                                className="object-contain"
                            />
                        </div>
                    )}

                    <div className="min-w-0 flex-1">
                        <h3
                            className={cn(
                                "wrap-break-word font-[650] text-[20px]!",
                                font.figtree.className,
                            )}
                        >
                            {asset.name}
                        </h3>

                        <p className="wrap-break-word flex items-center gap-2 truncate text-ellipsis text-muted-foreground text-sm leading-5">
                            {[
                                asset.vehicle?.buildYear,
                                asset.vehicle?.make,
                                asset.vehicle?.model,
                            ]
                                .filter(Boolean)
                                .join(" ")}

                            {asset.vehicle?.condition && (
                                <Badge
                                    variant="outline"
                                    className={cn(
                                        "rounded-full",
                                        CONDITION_COLORS[
                                            asset.vehicle
                                                ?.condition as keyof typeof CONDITION_COLORS
                                        ],
                                    )}
                                >
                                    {
                                        CONDITION_ICONS[
                                            asset.vehicle
                                                ?.condition as keyof typeof CONDITION_ICONS
                                        ]
                                    }
                                    {
                                        CONDITION_LABELS[
                                            asset.vehicle
                                                ?.condition as keyof typeof CONDITION_LABELS
                                        ]
                                    }
                                </Badge>
                            )}
                        </p>
                    </div>
                </div>

                <Separator className="opacity-60" />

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

                    <VehicleActions asset={asset} loans={loans} />
                </div>
            </FramePanel>
        </Frame>
    );
}
