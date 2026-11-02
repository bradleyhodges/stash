"use client";

import type { Liability, VehicleAsset } from "@/lib/wealth/types";

import { OwnedAssetActions } from "./owned-asset-actions";

export function VehicleActions({
    asset,
    loans,
}: {
    asset: VehicleAsset;
    loans: Liability[];
}) {
    return (
        <OwnedAssetActions
            asset={asset}
            loans={loans}
            kind="vehicle"
            valueLabel="Update vehicle value"
        />
    );
}
