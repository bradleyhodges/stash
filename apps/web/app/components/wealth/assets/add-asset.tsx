"use client";

import type { JSX } from "react";
import { AssetDialog } from "./asset-dialog";
import { useAssets } from "./assets-provider";

export const AddAsset = (): JSX.Element | null => {
    const { kind, query } = useAssets();

    return query.data ? (
        <AssetDialog kind={kind} liabilities={query.data.liabilities} />
    ) : null;
};
