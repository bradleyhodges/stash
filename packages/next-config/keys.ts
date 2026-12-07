import process from "node:process";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

const SERVER_ENV_SCHEMA = {
    ANALYZE: z.string().optional(),
    NEXT_RUNTIME: z.enum(["nodejs", "edge"]).optional(), // Added by Vercel

    // Stash mandatory keys
    STASH_ENCRYPTION_KEY: z.string().min(64),
    STASH_PUBLIC_ORIGIN: z.url().default("http://localhost:3000"),

    // Stash-specific overrides
    STASH_COINMARKETCAP_API_KEY: z.string().min(1).optional(),
    STASH_REDBARK_API_KEY: z.string().min(1).optional(),
    STASH_REDBARK_API_BASE_URL: z
        .url({ protocol: /^https$/ })
        .optional()
        .default("https://api.redbark.com/v2"),
    STASH_OPENAI_API_KEY: z.string().min(1).optional(),
    STASH_BRANDFETCH_API_KEY: z.string().min(1).optional(),
    STASH_BRANDFETCH_CLIENT_ID: z.string().min(1).optional(),
    STASH_BRANDFETCH_LOGO_CACHE_AUTHORIZED: z
        .stringbool()
        .optional()
        .default(true),
    STASH_GOLDAPI_API_KEY: z.string().min(1).optional(),
    STASH_AUTOHUB_API_KEY: z.string().min(1).optional(), // Obtain here: https://rapidapi.com/sparior/api/autohub1
    STASH_AUTOHUB_API_BASE_URL: z
        .url({ protocol: /^https$/ })
        .optional()
        .default("https://autohub1.p.rapidapi.com"),
    STASH_PRO_PRODUCT_KEY: z.string().min(29).optional(),
    STASH_STORAGE_DIR: z.string().min(1).optional().default("/storage"),
    STASH_LOGS_DIR: z.string().min(1).optional().default("/logs"),
};

const CLIENT_ENV_SCHEMA = {
    NEXT_PUBLIC_WEB_URL: z.url().optional(),
    NEXT_PUBLIC_DOCS_URL: z
        .url()
        .optional()
        .default("https://docs.usestash.net"),
};

type NextConfigEnvironment = Readonly<
    z.output<z.ZodObject<typeof SERVER_ENV_SCHEMA>> &
        z.output<z.ZodObject<typeof CLIENT_ENV_SCHEMA>>
>;

/**
 * Reads the environment that configures integrations and public URLs for Next.js.
 *
 * @returns Validated server and client settings with their defaults applied.
 *
 * @throws If a required value is missing or a configured value is invalid.
 */
export const keys = (): NextConfigEnvironment =>
    createEnv({
        server: SERVER_ENV_SCHEMA,
        client: CLIENT_ENV_SCHEMA,
        runtimeEnv: {
            ANALYZE: process.env.ANALYZE,
            NEXT_RUNTIME: process.env.NEXT_RUNTIME,
            NEXT_PUBLIC_WEB_URL: process.env.NEXT_PUBLIC_WEB_URL,
            NEXT_PUBLIC_DOCS_URL: process.env.NEXT_PUBLIC_DOCS_URL,
            STASH_ENCRYPTION_KEY: process.env.STASH_ENCRYPTION_KEY,
            STASH_COINMARKETCAP_API_KEY:
                process.env.STASH_COINMARKETCAP_API_KEY,
            STASH_REDBARK_API_KEY: process.env.STASH_REDBARK_API_KEY,
            STASH_REDBARK_API_BASE_URL: process.env.STASH_REDBARK_API_BASE_URL,
            STASH_OPENAI_API_KEY: process.env.STASH_OPENAI_API_KEY,
            STASH_BRANDFETCH_API_KEY: process.env.STASH_BRANDFETCH_API_KEY,
            STASH_BRANDFETCH_CLIENT_ID: process.env.STASH_BRANDFETCH_CLIENT_ID,
            STASH_BRANDFETCH_LOGO_CACHE_AUTHORIZED:
                process.env.STASH_BRANDFETCH_LOGO_CACHE_AUTHORIZED,
            STASH_GOLDAPI_API_KEY: process.env.STASH_GOLDAPI_API_KEY,
            STASH_AUTOHUB_API_KEY: process.env.STASH_AUTOHUB_API_KEY,
            STASH_AUTOHUB_API_BASE_URL: process.env.STASH_AUTOHUB_API_BASE_URL,
            STASH_PRO_PRODUCT_KEY: process.env.STASH_PRO_PRODUCT_KEY,
            STASH_STORAGE_DIR: process.env.STASH_STORAGE_DIR,
            STASH_LOGS_DIR: process.env.STASH_LOGS_DIR,
            STASH_PUBLIC_ORIGIN: process.env.STASH_PUBLIC_ORIGIN,
        },
    });
