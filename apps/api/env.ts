import { keys as auth } from "@repo/auth/keys";
import { keys as database } from "@repo/database/keys";
import { keys as observability } from "@repo/observability/keys";
import { keys as security } from "@repo/security/keys";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const env = createEnv({
    extends: [auth(), database(), observability(), security()],
    server: {
        GOLDAPI_API_KEY: z.string().min(1).optional(),
        SECRET_HEALTHCHECK_AUTH_KEY: z.string().min(16).optional(),
        VERCEL_URL: z.string().optional(),
    },
    client: {},
    runtimeEnv: {
        GOLDAPI_API_KEY: process.env.GOLDAPI_API_KEY,
        SECRET_HEALTHCHECK_AUTH_KEY: process.env.SECRET_HEALTHCHECK_AUTH_KEY,
        VERCEL_URL: process.env.VERCEL_URL,
    },
});
