"use client";

import type { JSX } from "react";
import type { Liability, VehicleAsset } from "@/lib/wealth/types";
import { OwnedAssetActions } from "./owned-asset-actions";

export const VehicleActions = ({
    asset,
    loans,
}: {
    asset: VehicleAsset;
    loans: Liability[];
}): JSX.Element => (
    <OwnedAssetActions
        asset={asset}
        loans={loans}
        kind="vehicle"
        valueLabel="Update vehicle value"
    />
);
