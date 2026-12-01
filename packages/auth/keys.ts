import { keys as database } from "@repo/database/keys";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

import { usableAuthSecret } from "./secret";

export const keys = () =>
    createEnv({
        extends: [database()],
        server: {
            AUTH_SECRET: z
                .string()
                .min(32)
                .refine(
                    (secret) =>
                        process.env.NODE_ENV !== "production" ||
                        process.env.NEXT_PHASE === "phase-production-build" ||
                        usableAuthSecret(secret),
                    "Use a unique, randomly generated authentication secret.",
                ),
        },
        client: {},
        runtimeEnv: {
            AUTH_SECRET: process.env.AUTH_SECRET,
        },
    });
