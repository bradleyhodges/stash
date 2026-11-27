import { LayerCard } from "@repo/design-system/components/kumo/components/layer-card";
import { cn } from "cnfast";
import type { ReactElement } from "react";
import { Skeleton } from "skullet/react";

import { WorkspaceSample } from "../wealth/shared/workspace-skeleton";

interface PortalRouteLoadingProps {
    className?: string;
    density?: "compact" | "standard";
    sidebar?: boolean;
}

/** Reserve the dashboard's responsive columns while Next.js loads the route. */
export const PortalRouteLoading = ({
    className,
    density = "standard",
    sidebar = true,
}: PortalRouteLoadingProps): ReactElement => (
    <div role="status" className={cn("content px-6 py-8 lg:px-8", className)}>
        <Skeleton loading label="Loading dashboard">
            <div className="space-y-6">
                <header className="space-y-1">
                    <h1 className="text-2xl font-semibold">Your dashboard</h1>
                    <p className="text-sm">Dashboard refreshed today</p>
                </header>
                <div
                    className={cn(
                        "grid gap-6",
                        sidebar &&
                            "2xl:grid-cols-[minmax(0,3fr)_minmax(20rem,1fr)]",
                    )}
                >
                    <WorkspaceSample compact={density === "compact"} />
                    {sidebar && (
                        <div className="space-y-6">
                            {[
                                "Financial quarter",
                                "Insights",
                                "Wealth distribution",
                            ].map((title) => (
                                <LayerCard
                                    key={title}
                                    className="space-y-2 p-5"
                                >
                                    <h2 className="font-semibold">{title}</h2>
                                    <p className="text-sm">
                                        Your financial overview for this period
                                    </p>
                                </LayerCard>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </Skeleton>
    </div>
);
