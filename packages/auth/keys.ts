import { keys as database } from "@repo/database/keys";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";
import { usableAuthSecret } from "./secret";

type AuthEnvironment = ReturnType<typeof database> &
    Readonly<{ AUTH_SECRET: string }>;

/**
 * Read the authentication secret and its database configuration.
 *
 * @returns The validated server environment.
 *
 * @throws {Error} If required configuration is missing or invalid.
 */
export const keys = (): AuthEnvironment =>
    createEnv({
        extends: [database()],
        server: {
            AUTH_SECRET: z
                .string()
                .min(32)
                .refine(
                    // Allow the build placeholder during compilation only
                    (secret: string): boolean =>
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
