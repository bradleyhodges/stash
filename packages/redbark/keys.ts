import process from "node:process";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

const API_ORIGIN = "https://api.redbark.com";
const DEFAULT_API_URL = `${API_ORIGIN}/v2`;

interface RedbarkKeys {
    readonly REDBARK_API_BASE_URL: string;
    readonly REDBARK_API_KEY: string;
}

/**
 * Read credentials for the official Redbark v2 API from the server environment.
 *
 * @returns The validated key and base URL, defaulting to the official v2 endpoint.
 *
 * @throws {Error} If the API key is missing or the URL targets another resource.
 */
export const keys = (): RedbarkKeys =>
    createEnv({
        extends: [],
        server: {
            REDBARK_API_BASE_URL: z
                .url()
                .refine((value: string): boolean => {
                    const url = new URL(value);

                    // Keep environment-supplied credentials on the official API endpoint
                    return (
                        url.origin === API_ORIGIN &&
                        /^\/v2\/?$/.test(url.pathname) &&
                        !url.search &&
                        !url.hash &&
                        !url.username &&
                        !url.password
                    );
                }, `Expected ${DEFAULT_API_URL}`)
                .default(DEFAULT_API_URL),
            REDBARK_API_KEY: z.string().min(1),
        },
        client: {},
        runtimeEnv: {
            REDBARK_API_BASE_URL: process.env.REDBARK_API_BASE_URL,
            REDBARK_API_KEY: process.env.REDBARK_API_KEY,
        },
    });
