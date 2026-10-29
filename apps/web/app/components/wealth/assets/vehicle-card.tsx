import { Badge } from "@repo/design-system/components/badge";
import { Frame, FramePanel } from "@repo/design-system/components/frame";
import { Separator } from "@repo/design-system/components/separator";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconHammer,
    IconRecycle,
    IconSparkles,
    IconThumbDown,
    IconThumbUp,
    IconTrash,
} from "@tabler/icons-react";

import type { Liability, VehicleAsset } from "@/lib/wealth/types";

import {
    AssetLinkedFinance,
    AssetValueFooter,
    AssetValueSummary,
} from "./asset-card-summary";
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
                                "text-[20px]! font-[650] wrap-break-word",
                                font.figtree.className,
                            )}
                        >
                            {asset.name}
                        </h3>

                        <p className="flex items-center gap-2 truncate text-sm leading-5 wrap-break-word text-ellipsis text-muted-foreground">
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

                <AssetValueSummary asset={asset} />
                <AssetLinkedFinance asset={asset} loans={loans} />
                <AssetValueFooter asset={asset}>
                    <VehicleActions asset={asset} loans={loans} />
                </AssetValueFooter>
            </FramePanel>
        </Frame>
    );
}
