import process from "node:process";
import { keys as nextConfig } from "@repo/next-config/keys";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";
import {
    DATABASE_URL_SYNTAX_SCHEMA,
    VALID_DOCKER_CONTAINER_PORT_SCHEMA,
} from "./schemas";

/**
 * Constructs the default PostgreSQL connection URL from the
 * configured database name and runtime credentials.
 *
 * Only invoked when DATABASE_URL is undefined.
 *
 * @param user - The user to connect as. Must be either "stash_runtime" or "stash_admin".
 * @returns The fully resolved PostgreSQL connection URL.
 * @throws {Error} When neither DATABASE_URL nor DB_PASSWORD is set.
 */
const getDefaultDatabaseUrl = (
    user: "stash_runtime" | "stash_admin",
): string => {
    const password = process.env.DB_PASSWORD;

    if (!password) {
        throw new Error(
            "DATABASE_URL is not configured. Set DATABASE_URL or provide a non-empty DB_PASSWORD.",
        );
    }

    return (
        `postgresql://${user}:` +
        `${encodeURIComponent(password)}` +
        `@postgres:5432/stash`
    );
};

export const env = createEnv({
    extends: [nextConfig()],
    server: {
        // Stash container directory paths
        STASH_DATA_DIR: z.string().default("/data"),
        STASH_STORAGE_DIR: z.string().default("/data/storage"),

        // Web server variables
        HOST: z.string().default("127.0.0.1"),
        PORT: VALID_DOCKER_CONTAINER_PORT_SCHEMA.default(6350),
        STASH_INSTANCE_URL: z.url().default("http://localhost:6350"),
        CORS_ORIGIN: z.string().optional(),
        TRUST_PROXY: z.string().optional(),

        // Database/PostgreSQL variables
        DATABASE_URL: DATABASE_URL_SYNTAX_SCHEMA.prefault(
            getDefaultDatabaseUrl("stash_runtime"),
        ),
        MIGRATION_DATABASE_URL: DATABASE_URL_SYNTAX_SCHEMA.prefault(
            getDefaultDatabaseUrl("stash_admin"),
        ),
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
