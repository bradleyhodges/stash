import { EmptyState } from "../shared/empty-state";
import { AssetDialog } from "./asset-dialog";
import {
    type AssetCollectionProps,
    CollectionPagination,
} from "./collection-pagination";
import { PropertyAssetCard } from "./property-card";

export function PropertyCollection({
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
                    title="Add your first property"
                    description="Record a current value and, if it's financed, create or link the loan in the same step."
                    action={
                        <AssetDialog
                            kind="property"
                            liabilities={liabilities}
                        />
                    }
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {assets.map((asset) => (
                        <PropertyAssetCard
                            key={asset.id}
                            asset={asset}
                            loans={liabilities}
                        />
                    ))}
                </div>
            )}
            <CollectionPagination
                {...pagination}
                count={assets.length}
                label="Property"
            />
        </section>
    );
}
