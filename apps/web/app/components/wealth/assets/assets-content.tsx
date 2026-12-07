"use client";

import type { JSX, ReactNode } from "react";
import { money } from "@/lib/wealth/format";
import { LoadState, RefreshNotice } from "../shared/load-state";
import { Metrics } from "../shared/metrics";
import { Notice } from "../shared/notice";
import { useAssets } from "./assets-provider";
import { AssetsTable } from "./assets-table";
import { ASSET_LABELS } from "./labels";
import { PropertyCollection } from "./property-collection";
import { VehicleCollection } from "./vehicle-collection";

/**
 * Builds the selected asset view while limiting reported totals to the report currency.
 *
 * @param props - The heading rendered above the asset collection.
 */
export const AssetsContent = ({
    sectionHeader,
}: {
    sectionHeader: ReactNode;
}): JSX.Element => {
    const { kind, page, query, setPage, missingRecord } = useAssets();
    const data = query.data;
    const assets = data?.assets.filter((asset) => asset.kind === kind) ?? [];

    // Limit aggregate values to the reporting currency while retaining all assets in the collection
    const local = assets.filter(
        (asset) => asset.currency === data?.reportingCurrency,
    );
    const collection = data && {
        assets,
        liabilities: data.liabilities,
        pagination: data.pagination.assets,
        page,
        onPage: setPage,
        sectionHeader,
    };

    return (
        <>
            {missingRecord && (
                <Notice>
                    The linked {ASSET_LABELS[kind].singular} is no longer
                    available.
                </Notice>
            )}

            {!data || !collection ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <RefreshNotice
                        error={query.error}
                        isFetching={query.isFetching}
                        retry={() => void query.refetch()}
                    />

                    <Metrics
                        items={[
                            {
                                label:
                                    kind === "other"
                                        ? "Asset value"
                                        : "Recorded value",
                                detail: `Shown assets · ${data.reportingCurrency}`,
                                value: money(
                                    local.reduce(
                                        (sum, asset) =>
                                            sum + asset.currentValue,
                                        0,
                                    ),
                                    data.reportingCurrency,
                                ),
                            },
                            {
                                label: "Purchase value",
                                detail: `Shown assets · ${data.reportingCurrency}`,
                                value: money(
                                    local.reduce(
                                        (sum, asset) =>
                                            sum + asset.purchaseValue,
                                        0,
                                    ),
                                    data.reportingCurrency,
                                ),
                            },
                            {
                                label: "Assets shown",
                                value: assets.length,
                                detail: `${data.reportingCurrency} totals · other currencies shown per asset`,
                            },
                        ]}
                    />

                    {kind === "property" ? (
                        <PropertyCollection {...collection} />
                    ) : kind === "vehicle" ? (
                        <VehicleCollection {...collection} />
                    ) : (
                        <AssetsTable
                            rows={assets}
                            pagination={data.pagination.assets}
                            onPage={setPage}
                            header={sectionHeader}
                            accounts={data.accounts}
                            currency={data.reportingCurrency}
                            liabilities={data.liabilities}
                        />
                    )}
                </>
            )}
        </>
    );
};
