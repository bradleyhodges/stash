"use client";

import type { Asset, Liability } from "@/lib/wealth/types";

import { OwnedAssetActions } from "./owned-asset-actions";

export function PropertyActions({
    asset,
    loans,
}: {
    asset: Asset;
    loans: Liability[];
}) {
    return (
        <OwnedAssetActions
            asset={asset}
            loans={loans}
            kind="property"
            valueLabel="Update property value"
        />
    );
}
