"use client";

import type { JSONAPIResponseProps } from "@bradleyhodges/jsonapi";
import { useQuery } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";

type ApiResponse<T> = Omit<JSONAPIResponseProps<T>, "data"> & { data: T };

const toApiPath = (url: string) => {
    const relative = url.startsWith("/") ? url.slice(1) : url;

    return {
        path: `/api/${relative}`,
        queryKeyPath: relative,
    };
};

export const useApi = <T>(
    url: string,
    options: RequestInit = {},
    queryKey: string[] = [],
) => {
    const { csrfToken } = useCsrf();
    const { path, queryKeyPath } = toApiPath(url);

    return useQuery({
        queryKey: [queryKeyPath, csrfToken, ...queryKey],
        enabled: Boolean(csrfToken),
        queryFn: async () => {
            const headers = new Headers(options.headers);

            if (!headers.has("Content-Type")) {
                headers.set("Content-Type", "application/json");
            }

            if (csrfToken && !headers.has("X-CSRF-Token")) {
                headers.set("X-CSRF-Token", csrfToken);
            }

            const response = await fetch(path, {
                ...options,
                headers,
            });

            if (!response.ok) {
                throw new Error("Unable to load data. Please try again.");
            }

            return response.json() as Promise<ApiResponse<T>>;
        },
    });
};
