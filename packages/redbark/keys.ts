import process from "node:process";

import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        extends: [],
        server: {
            REDBARK_API_BASE_URL: z
                .url()
                .refine((value) => {
                    const url = new URL(value);

                    return (
                        url.origin === "https://api.redbark.com" &&
                        /^\/v2\/?$/.test(url.pathname) &&
                        !url.search &&
                        !url.hash &&
                        !url.username &&
                        !url.password
                    );
                }, "Expected https://api.redbark.com/v2")
                .default("https://api.redbark.com/v2"),
            REDBARK_API_KEY: z.string().min(1),
        },
        client: {},
        runtimeEnv: {
            REDBARK_API_BASE_URL: process.env.REDBARK_API_BASE_URL,
            REDBARK_API_KEY: process.env.REDBARK_API_KEY,
        },
    });
