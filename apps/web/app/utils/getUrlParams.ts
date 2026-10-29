import "server-only";

import { headers } from "next/headers";
import { cache } from "react";
import { parseQuery, parseUrl } from "url-lib";

export type GetUrlParamsNextParamsProp = Record<
    string,
    string | number | boolean | object | string[] | null | undefined
>;

export const getUrlParams = cache(
    async (
        url?: string,
        nextParams?:
            | Promise<GetUrlParamsNextParamsProp>
            | Awaited<Promise<GetUrlParamsNextParamsProp>>,
    ) => {
        // Initialize the url variable
        let useUrl = url;

        // If the url is not provided, use the current url
        if (!url) {
            // Read the request headers
            const headersList = await headers();

            // Retrieve the url from the request headers
            useUrl = headersList.get("x-url")!;

            // Check if the url is valid
            if (!useUrl) throw new Error("Invalid request");
        }

        const resolvedNextParams =
            nextParams instanceof Promise ? await nextParams : nextParams;

        // Parse the url
        const urlObj = parseUrl(useUrl);
        const urlParams = parseQuery(urlObj?.query);

        // Merge the nextjs params with the url params
        const mergedParams = { ...resolvedNextParams, ...urlParams };

        // Ensure only unique params are returned
        const uniqueParams: GetUrlParamsNextParamsProp = {};
        for (const [key, value] of Object.entries(mergedParams)) {
            // Check if the key/value is not in uniqueParams array
            if (!uniqueParams[key]) {
                // Add it to the uniqueParams object
                uniqueParams[key] = value;
                continue;
            }

            // It's already in the uniqueParams object. Is the value different?
            if (uniqueParams[key] !== value) {
                // Yes, it's a different value. Make the value an array and add the new value to it
                uniqueParams[key] = [uniqueParams[key], value];
            }
        }

        // Check if the url is valid and contains a query string
        if (!urlObj?.query) return mergedParams;

        // Parse the query string
        return uniqueParams;
    },
);
