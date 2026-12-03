import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

export type GetUrlParamsNextParamsProp = Record<
    string,
    string | number | boolean | object | string[] | null | undefined
>;

/** Merge route parameters with the distinct query values that share each name. */
export const getUrlParams = cache(
    async (
        url?: string,
        nextParams?:
            | Promise<GetUrlParamsNextParamsProp>
            | GetUrlParamsNextParamsProp,
    ): Promise<GetUrlParamsNextParamsProp> => {
        const requestUrl = url || (await headers()).get("x-url");
        if (!requestUrl) throw new Error("Invalid request");

        // Read repeated search parameters in order while retaining existing route values.
        const merged = new Map(Object.entries((await nextParams) ?? {}));
        const { searchParams } = new URL(requestUrl, "http://localhost");
        for (const [key, value] of searchParams) {
            const previous = merged.get(key);
            if (previous === undefined) {
                merged.set(key, value);
                continue;
            }

            const values: unknown[] = Array.isArray(previous)
                ? previous
                : [previous];
            if (!values.includes(value)) merged.set(key, [...values, value]);
        }

        return Object.fromEntries(merged);
    },
);
