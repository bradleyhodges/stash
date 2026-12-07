"use client";

import type { JSX } from "react";
import type { Asset, Liability } from "@/lib/wealth/types";
import { OwnedAssetActions } from "./owned-asset-actions";

export const PropertyActions = ({
    asset,
    loans,
}: {
    asset: Asset;
    loans: Liability[];
}): JSX.Element => (
    <OwnedAssetActions
        asset={asset}
        loans={loans}
        kind="property"
        valueLabel="Update property value"
    />
);
