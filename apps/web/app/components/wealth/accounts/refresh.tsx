"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconRefresh } from "@tabler/icons-react";
import type { ReactElement } from "react";
import { useAccounts } from "./provider";

export const AccountsRefresh = (): ReactElement => {
    const { query } = useAccounts();
    const label = query.isFetching ? "Refreshing..." : "Refresh balances";

    return (
        <Button
            variant="secondary"
            loading={query.isFetching}
            aria-label={label}
            icon={<IconRefresh className="size-4" />}
            onClick={() => void query.refetch()}
            className="w-39 justify-center text-center"
        >
            {label}
        </Button>
    );
};
