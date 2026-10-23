import process from "node:process";
import { vercel } from "@t3-oss/env-core/presets-zod";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        extends: [vercel()],
        server: {
            ANALYZE: z.string().optional(),
            NEXT_RUNTIME: z.enum(["nodejs", "edge"]).optional(), // Added by Vercel

            // Stash mandatory keys
            STASH_ENCRYPTION_KEY: z.string().min(64),
            STASH_PUBLIC_ORIGIN: z
                .string()
                .min(1)
                .url()
                .optional()
                .default("http://localhost:3000"),

            // Stash-specific overrides
            STASH_COINMARKETCAP_API_KEY: z.string().min(1).optional(),
            STASH_REDBARK_API_KEY: z.string().min(1).optional(),
            STASH_REDBARK_API_BASE_URL: z
                .string()
                .min(1)
                .url()
                .optional()
                .default("https://api.redbark.com/v2"),
            STASH_OPENAI_API_KEY: z.string().min(1).optional(),
            STASH_BRANDFETCH_API_KEY: z.string().min(1).optional(),
            STASH_BRANDFETCH_CLIENT_ID: z.string().min(1).optional(),
            STASH_BRANDFETCH_LOGO_CACHE_AUTHORIZED: z
                .boolean()
                .optional()
                .default(true),
            STASH_GOLDAPI_API_KEY: z.string().min(1).optional(),
            STASH_AUTOHUB_API_KEY: z.string().min(1).optional(), // Obtain here: https://rapidapi.com/sparior/api/autohub1
            STASH_AUTOHUB_API_BASE_URL: z
                .string()
                .min(1)
                .url()
                .optional()
                .default("https://autohub1.p.rapidapi.com"),
            STASH_PRO_PRODUCT_KEY: z.string().min(65).optional(),
            STASH_STORAGE_DIR: z.string().min(1).optional().default("/storage"),
            STASH_LOGS_DIR: z.string().min(1).optional().default("/logs"),
        },
        client: {
            NEXT_PUBLIC_WEB_URL: z.string().min(1).url().optional(),
            NEXT_PUBLIC_API_URL: z.string().min(1).url().optional(),
            NEXT_PUBLIC_DOCS_URL: z
                .string()
                .min(1)
                .url()
                .optional()
                .default("https://docs.usestash.net"),
        },
        runtimeEnv: {
            ANALYZE: process.env.ANALYZE,
            NEXT_RUNTIME: process.env.NEXT_RUNTIME,
            NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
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
