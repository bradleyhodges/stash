import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";
import process from "node:process";

export const keys = () =>
    createEnv({
        server: {
            DATABASE_URL: z.string(),
        },
        client: {},
        runtimeEnv: {
            DATABASE_URL: process.env.DATABASE_URL,
        },
    });
