import type { JSX, ReactNode } from "react";
import type { Asset, Liability, WealthState } from "@/lib/wealth/types";
import { CollectionFooter } from "../shared/collection-footer";

export interface AssetCollectionProps {
    assets: Asset[];
    liabilities: Liability[];
    pagination: WealthState["pagination"]["assets"];
    page: number;
    onPage: (page: number) => void;
    sectionHeader: ReactNode;
}

export const CollectionPagination = ({
    pagination,
    page,
    onPage,
    count,
    label,
}: Pick<AssetCollectionProps, "pagination" | "page" | "onPage"> & {
    count: number;
    label: string;
}): JSX.Element | null => {
    if (!pagination.hasMore && page <= 1) return null;

    return (
        <>
            <p className="text-sm text-muted-foreground">
                {count} {label.toLowerCase()} shown · pages include all asset
                types
            </p>

            <CollectionFooter {...pagination} onPage={onPage} />
        </>
    );
};
