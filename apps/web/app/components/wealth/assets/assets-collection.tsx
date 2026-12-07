import type { JSX } from "react";
import type { AssetKind } from "@/lib/wealth/types";
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent } from "../shared/section";
import { ArchiveAsset } from "./archive-asset";
import { AssetCard } from "./asset-card";
import { AssetDialog } from "./asset-dialog";
import {
    type AssetCollectionProps,
    CollectionPagination,
} from "./collection-pagination";
import { ASSET_LABELS } from "./labels";
import { ValueDialog } from "./value-dialog";

export const AssetsCollection = ({
    kind,
    assets,
    liabilities,
    sectionHeader,
    ...pagination
}: AssetCollectionProps & {
    kind: Exclude<AssetKind, "property">;
}): JSX.Element => {
    const label = ASSET_LABELS[kind];

    return (
        <Section>
            {sectionHeader}

            <SectionContent>
                {assets.length === 0 ? (
                    <EmptyState
                        title={`Add your first ${label.singular}`}
                        description="Record a current value and, if it's financed, create or link the loan in the same step."
                        action={
                            <AssetDialog
                                kind={kind}
                                liabilities={liabilities}
                            />
                        }
                    />
                ) : (
                    <div
                        className={`grid gap-4 ${assets.length > 1 ? "xl:grid-cols-2" : ""}`}
                    >
                        {assets.map((asset) => (
                            <AssetCard
                                key={asset.id}
                                asset={asset}
                                loans={liabilities}
                                actions={
                                    <>
                                        <ValueDialog asset={asset} />

                                        <AssetDialog
                                            kind={kind}
                                            asset={asset}
                                            liabilities={liabilities}
                                        />

                                        <ArchiveAsset asset={asset} />
                                    </>
                                }
                            />
                        ))}
                    </div>
                )}

                <CollectionPagination
                    {...pagination}
                    count={assets.length}
                    label={label.title}
                />
            </SectionContent>
        </Section>
    );
};
