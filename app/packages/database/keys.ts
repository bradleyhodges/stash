import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        server: {
            DATABASE_URL_AUTOMATION: z.string().optional(),
        },
        client: {},
        runtimeEnv: {
            DATABASE_URL_AUTOMATION: process.env.DATABASE_URL_AUTOMATION,
        },
    });
