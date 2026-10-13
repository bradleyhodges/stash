"use client";

import type { ReactNode } from "react";
import { LoadState } from "../shared/load-state";
import { LiabilityMetrics } from "./liabilities-metrics";
import { useLiabilities } from "./liabilities-provider";
import { LiabilitiesTable } from "./liabilities-table";

export function LiabilitiesContent({
    headers,
    notice,
}: {
    headers: Record<"liabilities", ReactNode>;
    notice: ReactNode;
}) {
    const { query, setPage } = useLiabilities();
    const data = query.data;

    console.log(data);

    return (
        <>
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <LiabilityMetrics data={data} />
                    <LiabilitiesTable
                        rows={data.liabilities}
                        pagination={data.pagination.liabilities}
                        onPage={setPage}
                        header={headers.liabilities}
                        accounts={data.accounts}
                    />
                    {notice}
                </>
            )}
        </>
    );
}
