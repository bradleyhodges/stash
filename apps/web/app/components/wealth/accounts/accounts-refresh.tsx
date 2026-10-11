"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconRefresh } from "@tabler/icons-react";
import { useAccounts } from "./accounts-provider";

export function AccountsRefresh() {
    const { query } = useAccounts();
    return (
        <Button
            variant="secondary"
            loading={query.isFetching}
            icon={<IconRefresh className="size-4" />}
            onClick={() => void query.refetch()}
            className="w-[156px] justify-center text-center"
        >
            {query.isFetching ? "Refreshing..." : "Refresh balances"}
        </Button>
    );
}
