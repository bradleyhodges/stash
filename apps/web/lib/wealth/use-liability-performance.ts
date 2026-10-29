"use client";

import { useQuery } from "@tanstack/react-query";

import type { LiabilityPerformance } from "./liability-performance";

export function useLiabilityPerformance() {
    return useQuery<LiabilityPerformance, Error>({
        queryKey: ["wealth", "liability-performance"],
        queryFn: async ({ signal }) => {
            const response = await fetch(
                "/api/wealth/liabilities/performance",
                { signal, cache: "no-store" },
            );
            if (!response.ok)
                throw new Error(
                    response.status === 401
                        ? "Please sign in again to view your loans."
                        : "Loan history and forecasts could not be loaded.",
                );

            return response.json() as Promise<LiabilityPerformance>;
        },
        staleTime: 30_000,
        retry: false,
    });
}
