"use client";

import {
    type UseQueryResult,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { settingsAccessDenied } from "../notifications/settings-response";
import { serviceJson } from "./client";
import {
    type InstanceEntitlements,
    instanceEntitlementsSchema,
} from "./contracts";

export { INSTANCE_ENTITLEMENTS_QUERY_KEY as instanceEntitlementsQueryKey };

// Share this member query across the instance independently of administrator settings
const INSTANCE_ENTITLEMENTS_QUERY_KEY = ["instance-entitlements"] as const;
const ENTITLEMENT_TIMEOUT_MS = 10_000;
const ENTITLEMENT_STALE_TIME_MS = 30_000;
const ENTITLEMENT_POLL_INTERVAL_MS = 60_000;

type EntitlementsQuery = Omit<UseQueryResult<InstanceEntitlements>, "data"> & {
    data: InstanceEntitlements | undefined;
};

/**
 * Shares confirmed capabilities across members and clears them when access is revoked.
 *
 * @returns The entitlement query with revoked data hidden immediately.
 */
export const useInstanceEntitlements = (): EntitlementsQuery => {
    const client = useQueryClient();
    const [blocked, setBlocked] = useState(false);
    const query = useQuery({
        queryKey: INSTANCE_ENTITLEMENTS_QUERY_KEY,
        enabled: !blocked,
        queryFn: async ({ signal }) =>
            serviceJson(
                await fetch("/_core/pro/entitlements", {
                    signal: AbortSignal.any([
                        signal,
                        AbortSignal.timeout(ENTITLEMENT_TIMEOUT_MS),
                    ]),
                    cache: "no-store",
                }),
                instanceEntitlementsSchema,
            ),
        retry: false,
        staleTime: ENTITLEMENT_STALE_TIME_MS,
        refetchInterval: blocked ? false : ENTITLEMENT_POLL_INTERVAL_MS,
    });
    const denied = blocked || settingsAccessDenied(query.error);
    if (denied && !blocked) setBlocked(true);

    useEffect(() => {
        if (denied)
            client.removeQueries({ queryKey: INSTANCE_ENTITLEMENTS_QUERY_KEY });
    }, [client, denied]);

    // Hide stale capabilities before the cache-removal effect reaches other readers
    return { ...query, data: denied ? undefined : query.data };
};
