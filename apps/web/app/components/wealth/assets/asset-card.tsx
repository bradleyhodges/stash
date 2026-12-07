import { Frame, FramePanel } from "@repo/design-system/components/frame";
import { IconCar, IconDiamond, IconHome } from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import type { Asset, Liability } from "@/lib/wealth/types";
import { BankLogo } from "../shared/bank-logo";
import { assetIdentity } from "./identity";
import { metalPriceDateLabel, usesMetalPrice } from "./metal-value";
import { PropertyCoverImage } from "./property-cover-image";

/** Identity first, then the latest dated value; optional details stay in the editor. */
export const AssetCard = ({
    asset,
    loans,
    actions,
}: {
    asset: Asset;
    loans: Liability[];
    actions: ReactNode;
}): JSX.Element => {
    const Icon =
        asset.kind === "vehicle"
            ? IconCar
            : asset.kind === "property"
              ? IconHome
              : IconDiamond;
    const identity = assetIdentity(asset);
    const metalPrice = usesMetalPrice(asset);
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
                {asset.kind === "property" && asset.coverPhotoUrl && (
                    <PropertyCoverImage
                        src={asset.coverPhotoUrl}
                        name={asset.name}
                    />
                )}

                <div className="flex items-start gap-3 p-5">
                    <div className="flex size-11 shrink-0 items-center justify-center text-primary">
                        <Icon className="size-6" aria-hidden="true" />
                    </div>

                    <div className="min-w-0 flex-1">
                        <h3 className="text-[16px] font-semibold wrap-break-word">
                            {asset.name}
                        </h3>

                        {identity && (
                            <p className="mt-1 text-sm leading-5 wrap-break-word text-muted-foreground">
                                {identity}
                            </p>
                        )}
                    </div>
                </div>

                <dl className="grid grid-cols-2 items-end gap-x-5 gap-y-4 px-5 pb-5 @lg:grid-cols-3">
                    <div className="col-span-2 @lg:col-span-1">
                        <dt className="text-sm text-muted-foreground">
                            {metalPrice
                                ? "Estimated metal value"
                                : "Recorded value"}{" "}
                            <span className="ml-1">{asset.currency}</span>
                        </dt>

                        <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                            {money(asset.currentValue, asset.currency)}
                        </dd>
                    </div>

                    <div>
                        <dt className="text-sm text-muted-foreground">
                            Purchase value
                        </dt>

                        <dd className="mt-1 font-medium tabular-nums">
                            {money(asset.purchaseValue, asset.currency)}
                        </dd>
                    </div>

                    <div>
                        <dt className="text-sm text-muted-foreground">
                            Value change
                        </dt>

                        <dd
                            className={`mt-1 font-medium tabular-nums ${change > 0 ? "text-emerald-700 dark:text-emerald-400" : change < 0 ? "text-amber-700 dark:text-amber-400" : ""}`}
                        >
                            {change > 0 ? "+" : ""}

                            {money(change, asset.currency)}
                        </dd>
                    </div>
                </dl>

                {linkedLoans.length > 0 && (
                    <div className="mx-5 mb-5 border-t border-kumo-line pt-4">
                        <h4 className="mb-2 text-sm font-medium">
                            Linked finance
                        </h4>

                        <ul className="divide-y divide-kumo-line">
                            {linkedLoans.map((loan, index) => (
                                <li
                                    key={asset.liabilityIds[index]}
                                    className="flex items-center justify-between gap-4 py-2 text-sm"
                                >
                                    <div className="min-w-0">
                                        <span className="flex items-center gap-2 font-medium">
                                            <BankLogo src={loan?.bankLogo} />

                                            {loan?.name ?? "Linked loan"}
                                        </span>

                                        <span className="text-muted-foreground">
                                            {loan
                                                ? `${percent(loan.interestRate)} p.a.`
                                                : "Open the editor to load this loan"}
                                        </span>
                                    </div>

                                    <span className="shrink-0 tabular-nums">
                                        {loan
                                            ? money(
                                                  loan.effectiveBalance,
                                                  loan.currency,
                                              )
                                            : "—"}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-kumo-line bg-kumo-tint/30 px-4 py-3">
                    <div className="text-sm">
                        <div>
                            {asset.liabilityIds.length
                                ? `${asset.liabilityIds.length} linked ${asset.liabilityIds.length === 1 ? "loan" : "loans"}`
                                : "Owned outright"}
                        </div>

                        <div className="mt-1 text-muted-foreground">
                            {metalPrice
                                ? metalPriceDateLabel(asset.valuationDate)
                                : `Valued ${dateLabel(asset.valuationDate)}`}
                        </div>
                    </div>

                    <div className="flex items-center gap-1">{actions}</div>
                </div>
            </FramePanel>
        </Frame>
    );
};
