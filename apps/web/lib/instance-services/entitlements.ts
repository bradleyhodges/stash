"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { settingsAccessDenied } from "../notifications/settings-response";
import { serviceJson } from "./client";
import { instanceEntitlementsSchema } from "./contracts";

// This is instance-wide member data, independent of the administrator settings cache.
export const instanceEntitlementsQueryKey = ["instance-entitlements"] as const;

/** Share confirmed capabilities across members; an outage retains data, lost access removes it. */
export const useInstanceEntitlements = () => {
    const client = useQueryClient();
    const [blocked, setBlocked] = useState(false);
    const query = useQuery({
        queryKey: instanceEntitlementsQueryKey,
        enabled: !blocked,
        queryFn: async ({ signal }) =>
            serviceJson(
                await fetch("/_core/pro/entitlements", {
                    signal: AbortSignal.any([
                        signal,
                        AbortSignal.timeout(10_000),
                    ]),
                    cache: "no-store",
                }),
                instanceEntitlementsSchema,
            ),
        retry: false,
        staleTime: 30_000,
        refetchInterval: blocked ? false : 60_000,
    });
    const denied = blocked || settingsAccessDenied(query.error);
    if (denied && !blocked) setBlocked(true);
    useEffect(() => {
        if (denied)
            client.removeQueries({ queryKey: instanceEntitlementsQueryKey });
    }, [client, denied]);

    // Hide stale membership immediately, before the cache-removal effect reaches other readers.
    return { ...query, data: denied ? undefined : query.data };
};
