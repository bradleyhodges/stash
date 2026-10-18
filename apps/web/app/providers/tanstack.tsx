"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

const AccountQueryProvider = ({ children }: { children: ReactNode }) => {
    const [queryClient] = useState(() => new QueryClient());

    useEffect(() => () => queryClient.clear(), [queryClient]);

    return (
        <QueryClientProvider client={queryClient}>
            {children}
        </QueryClientProvider>
    );
};

/** Account changes replace the cache before children can read previous data. */
export const TanstackProvider = ({
    accountId,
    children,
}: {
    accountId: string;
    children: ReactNode;
}) => {
    return (
        <AccountQueryProvider key={accountId}>{children}</AccountQueryProvider>
    );
};
