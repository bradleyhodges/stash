import { Frame, FramePanel } from "@repo/design-system/components/frame";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconHome } from "@tabler/icons-react";

import type { Asset, Liability } from "@/lib/wealth/types";

import {
    AssetLinkedFinance,
    AssetValueFooter,
    AssetValueSummary,
} from "./asset-card-summary";
import { PropertyActions } from "./property-actions";
import { PropertyCoverDialog } from "./property-cover-dialog";
import { PropertyCoverImage } from "./property-cover-image";
import { PropertyValuationStatus } from "./property-valuation-status";

export function PropertyAssetCard({
    asset,
    loans,
}: {
    asset: Asset;
    loans: Liability[];
}) {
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

                    <div className="absolute inset-0 z-20 flex flex-col items-start justify-end gap-0.5 p-5 text-white text-shadow-lg">
                        <div className="flex flex-row items-center gap-2">
                            <h3
                                className={cn(
                                    "text-[20px]! font-semibold wrap-break-word",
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

                <AssetValueSummary asset={asset} />
                {(asset.property?.realestatePropertyId ||
                    asset.property?.valuationSync?.estimate) && (
                    <PropertyValuationStatus asset={asset} />
                )}
                <AssetLinkedFinance asset={asset} loans={loans} />
                <AssetValueFooter asset={asset}>
                    <PropertyActions asset={asset} loans={loans} />
                </AssetValueFooter>
            </FramePanel>
        </Frame>
    );
}
