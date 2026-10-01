import { keys as database } from "@repo/database/keys";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        extends: [database()],
        server: {
            AUTH_SECRET: z.string().min(32),
        },
        client: {},
        runtimeEnv: {
            AUTH_SECRET: process.env.AUTH_SECRET,
        },
    });
