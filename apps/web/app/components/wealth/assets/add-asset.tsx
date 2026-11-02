"use client";

import { AssetDialog } from "./asset-dialog";
import { useAssets } from "./assets-provider";

export function AddAsset() {
    const { kind, query } = useAssets();

    return query.data ? (
        <AssetDialog kind={kind} liabilities={query.data.liabilities} />
    ) : null;
}
