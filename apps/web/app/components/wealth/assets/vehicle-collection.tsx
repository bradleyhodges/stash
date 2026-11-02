import type { VehicleAsset } from "@repo/database/wealth/types";

import { EmptyState } from "../shared/empty-state";
import { AssetDialog } from "./asset-dialog";
import {
    type AssetCollectionProps,
    CollectionPagination,
} from "./collection-pagination";
import { VehicleAssetCard } from "./vehicle-card";

export function VehicleCollection({
    assets,
    liabilities,
    sectionHeader,
    ...pagination
}: AssetCollectionProps) {
    return (
        <section className="space-y-4">
            {sectionHeader}
            {assets.length === 0 ? (
                <EmptyState
                    title="Add your first vehicle"
                    description="Record a current value and, if it's financed, create or link the loan in the same step."
                    action={
                        <AssetDialog kind="vehicle" liabilities={liabilities} />
                    }
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {assets.map((asset) => (
                        <VehicleAssetCard
                            key={asset.id}
                            asset={asset as VehicleAsset}
                            loans={liabilities}
                        />
                    ))}
                </div>
            )}
            <CollectionPagination
                {...pagination}
                count={assets.length}
                label="Vehicle"
            />
        </section>
    );
}
