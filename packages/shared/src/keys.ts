import process from "node:process";
import { keys as nextConfig } from "@repo/next-config/keys";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";
import {
    DATABASE_URL_SYNTAX_SCHEMA,
    VALID_DOCKER_CONTAINER_PORT_SCHEMA,
} from "./schemas";

export const env = createEnv({
    extends: [nextConfig()],
    server: {
        // Stash container directory paths
        STASH_DATA_DIR: z.string().default("/data"),
        STASH_STORAGE_DIR: z.string().default("/data/storage"),

        // Web server variables
        HOST: z.string().default("0.0.0.0"),
        PORT: VALID_DOCKER_CONTAINER_PORT_SCHEMA.default(6350),
        STASH_INSTANCE_URL: z.url().default("http://localhost:6350"),
        CORS_ORIGIN: z.string().optional(),
        TRUST_PROXY: z.string().optional(),

        // Database/PostgreSQL variables
        DATABASE_URL: DATABASE_URL_SYNTAX_SCHEMA,
        MIGRATION_DATABASE_URL: DATABASE_URL_SYNTAX_SCHEMA,
        DATABASE_SSL: z.boolean().default(false),

        // Node.js variables
        LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
        NODE_ENV: z.enum(["development", "production"]).default("production"),
    },
    runtimeEnv: {
        STASH_DATA_DIR: process.env.STASH_DATA_DIR,
        STASH_STORAGE_DIR: process.env.STASH_STORAGE_DIR,
        HOST: process.env.HOST,
        PORT: process.env.PORT,
        STASH_INSTANCE_URL: process.env.STASH_INSTANCE_URL,
        CORS_ORIGIN: process.env.CORS_ORIGIN,
        TRUST_PROXY: process.env.TRUST_PROXY,
        DATABASE_URL: process.env.DATABASE_URL,
        MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL,
        DATABASE_SSL: process.env.DATABASE_SSL,
        LOG_LEVEL: process.env.LOG_LEVEL,
        NODE_ENV: process.env.NODE_ENV,
    },
});
