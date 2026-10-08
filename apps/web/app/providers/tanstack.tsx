"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// Create a Tanstack Query client
const queryClient = new QueryClient();

export const TanstackProvider = ({
    children,
}: {
    children: React.ReactNode;
}) => {
    return (
        <QueryClientProvider client={queryClient}>
            {children}
        </QueryClientProvider>
    );
};
