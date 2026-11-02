import { LayerCard } from "@repo/design-system/components/kumo/components/layer-card";
import { SkeletonLine } from "@repo/design-system/components/kumo/components/loader";
import { cn } from "cnfast";

interface PortalRouteLoadingProps {
    className?: string;
    density?: "compact" | "standard";
    sidebar?: boolean;
}

const summaryTileIds = ["summary-one", "summary-two", "summary-three"];
const primaryRowIds = ["primary-one", "primary-two", "primary-three"];
const secondaryRowIds = ["secondary-one", "secondary-two", "secondary-three"];

const HeaderSkeleton = () => (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
            <div className="mt-1 size-8 shrink-0 rounded-lg bg-kumo-tint" />
            <div className="min-w-0 flex-1 space-y-3">
                <SkeletonLine className="h-8 max-w-80" minWidth={45} />
                <SkeletonLine className="h-4 max-w-xl" minWidth={70} />
            </div>
        </div>
        <div className="h-9 w-36 rounded-lg bg-kumo-tint" />
    </div>
);

const SummaryTileSkeleton = ({ id }: { id: string }) => (
    <LayerCard key={id} className="p-4">
        <div className="flex items-center gap-3">
            <div className="size-10 shrink-0 rounded-lg bg-kumo-tint" />
            <div className="min-w-0 flex-1 space-y-2">
                <SkeletonLine className="h-3 max-w-24" minWidth={55} />
                <SkeletonLine className="h-6 max-w-32" minWidth={45} />
            </div>
        </div>
    </LayerCard>
);

const PrimaryPanelSkeleton = ({
    density,
}: {
    density: "compact" | "standard";
}) => (
    <LayerCard className="p-0">
        <div className="border-b border-kumo-line px-5 py-4">
            <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-2">
                    <SkeletonLine className="h-5 max-w-48" minWidth={50} />
                    <SkeletonLine className="h-4 max-w-md" minWidth={70} />
                </div>
                <div className="h-7 w-24 rounded-lg bg-kumo-tint" />
            </div>
        </div>
        <div
            className={cn(
                "space-y-4 p-5",
                density === "compact" && "space-y-3",
            )}
        >
            {primaryRowIds.map((rowId) => (
                <div
                    key={rowId}
                    className="grid gap-4 rounded-lg border border-kumo-line bg-kumo-base p-4 sm:grid-cols-[minmax(8rem,10rem)_1fr_auto]"
                >
                    <div className="space-y-2">
                        <SkeletonLine className="h-4 max-w-28" minWidth={60} />
                        <SkeletonLine className="h-3 max-w-20" minWidth={45} />
                    </div>
                    <div className="space-y-2">
                        <SkeletonLine className="h-4 max-w-md" minWidth={75} />
                        <SkeletonLine className="h-3 max-w-sm" minWidth={55} />
                    </div>
                    <div className="h-7 w-24 rounded-lg bg-kumo-tint" />
                </div>
            ))}
        </div>
    </LayerCard>
);

const SidebarPanelSkeleton = () => (
    <div className="space-y-6">
        {secondaryRowIds.map((rowId) => (
            <LayerCard key={rowId} className="p-5">
                <div className="mb-4 flex items-start gap-3">
                    <div className="size-10 shrink-0 rounded-lg bg-kumo-tint" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <SkeletonLine className="h-5 max-w-40" minWidth={55} />
                        <SkeletonLine className="h-4 max-w-56" minWidth={70} />
                    </div>
                </div>
                <div className="space-y-3">
                    <SkeletonLine className="h-4" minWidth={82} />
                    <SkeletonLine className="h-4" minWidth={68} />
                    <SkeletonLine className="h-4 max-w-64" minWidth={48} />
                </div>
            </LayerCard>
        ))}
    </div>
);

export function PortalRouteLoading({
    className,
    density = "standard",
    sidebar = true,
}: PortalRouteLoadingProps) {
    return (
        <div
            aria-busy="true"
            className={cn("content space-y-6 px-6 py-8 lg:px-8", className)}
        >
            <HeaderSkeleton />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {summaryTileIds.map((tileId) => (
                    <SummaryTileSkeleton key={tileId} id={tileId} />
                ))}
            </div>

            <div
                className={cn(
                    "grid grid-cols-1 gap-6",
                    sidebar &&
                        "xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]",
                )}
            >
                <PrimaryPanelSkeleton density={density} />
                {sidebar && <SidebarPanelSkeleton />}
            </div>

            <span className="sr-only">Loading</span>
        </div>
    );
}
