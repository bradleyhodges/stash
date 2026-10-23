import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        server: {
            DATABASE_URL: z
                .url()
                .refine(
                    (value) => /^postgres(?:ql)?:\/\//.test(value),
                    "Use a PostgreSQL connection URL",
                )
                .optional(),
            STASH_DATABASE_URL_FILE: z.string().min(1).optional(),
            DATABASE_SSL: z.enum(["true", "false"]).optional(),
            DATABASE_SSL_CA: z.string().optional(),
            STASH_STORAGE_DIR: z.string().min(1).optional(),
        },
        client: {},
        runtimeEnv: {
            DATABASE_URL: process.env.DATABASE_URL,
            STASH_DATABASE_URL_FILE: process.env.STASH_DATABASE_URL_FILE,
            DATABASE_SSL: process.env.DATABASE_SSL,
            DATABASE_SSL_CA: process.env.DATABASE_SSL_CA,
            STASH_STORAGE_DIR: process.env.STASH_STORAGE_DIR,
        },
    });
