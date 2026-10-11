"use client";
import { type ReactNode, useState } from "react";
import { useWealth } from "@/lib/wealth/client";
import { LoadState } from "../shared/load-state";
import { SuperAccountsTable } from "./accounts-table";
import { ContributionsTable } from "./contributions-table";
import { SuperMetrics } from "./super-metrics";

export function SuperContent({
    headers,
    notice,
}: {
    headers: Record<"superAccounts" | "superContributions", ReactNode>;
    notice: ReactNode;
}) {
    const [page, setPage] = useState(1);
    const query = useWealth(page);
    const data = query.data;
    return (
        <>
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    <SuperMetrics data={data} />
                    <SuperAccountsTable
                        rows={data.superAccounts}
                        pagination={data.pagination.superAccounts}
                        onPage={setPage}
                        header={headers.superAccounts}
                    />
                    <ContributionsTable
                        rows={data.superContributions}
                        pagination={data.pagination.superContributions}
                        onPage={setPage}
                        header={headers.superContributions}
                    />
                    {notice}
                </>
            )}
        </>
    );
}
