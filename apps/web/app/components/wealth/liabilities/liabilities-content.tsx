"use client";

import type { JSX, ReactNode } from "react";
import { LoadState, RefreshNotice } from "../shared/load-state";
import { LiabilityMetrics } from "./liabilities-metrics";
import { useLiabilities } from "./liabilities-provider";
import { LiabilitiesTable } from "./liabilities-table";

export const LiabilitiesContent = ({
    headers,
    notice,
}: {
    headers: Record<"liabilities", ReactNode>;
    notice?: ReactNode;
}): JSX.Element => {
    const { query, setPage } = useLiabilities();
    const data = query.data;

    return (
        <>
            <LiabilityMetrics />

            {!data ? (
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

                    <LiabilitiesTable
                        rows={data.liabilities}
                        pagination={data.pagination.liabilities}
                        onPage={setPage}
                        header={headers.liabilities}
                        accounts={data.accounts}
                        currency={data.reportingCurrency}
                    />

                    {notice}
                </>
            )}
        </>
    );
};
