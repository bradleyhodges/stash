import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        server: {
            BETTERSTACK_API_KEY: z.string().min(1).optional(),
            BETTERSTACK_URL: z.string().min(1).url().optional(),

            // Added by Sentry Integration, Vercel Marketplace
            SENTRY_ORG: z.string().min(1).optional(),
            SENTRY_PROJECT: z.string().min(1).optional(),
            SENTRY_RELEASE: z.string().min(1).optional(),
            SENTRY_ENVIRONMENT: z.string().min(1).optional(),
            SENTRY_TRACES_SAMPLE_RATE: z.string().min(1).optional(),
            SENTRY_PROFILES_SAMPLE_RATE: z.string().min(1).optional(),
            SENTRY_ENABLE_LOGS: z.string().min(1).optional(),
            SENTRY_DEBUG: z.string().min(1).optional(),
        },
        client: {
            // Added by Sentry Integration, Vercel Marketplace
            NEXT_PUBLIC_SENTRY_DSN: z.string().min(1).url().optional(),
            NEXT_PUBLIC_SENTRY_ENVIRONMENT: z.string().min(1).optional(),
            NEXT_PUBLIC_SENTRY_RELEASE: z.string().min(1).optional(),
            NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: z.string().min(1).optional(),
            NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE: z
                .string()
                .min(1)
                .optional(),
            NEXT_PUBLIC_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE: z
                .string()
                .min(1)
                .optional(),
            NEXT_PUBLIC_SENTRY_ENABLE_LOGS: z.string().min(1).optional(),
            NEXT_PUBLIC_SENTRY_DEBUG: z.string().min(1).optional(),
        },
        runtimeEnv: {
            BETTERSTACK_API_KEY: process.env.BETTERSTACK_API_KEY,
            BETTERSTACK_URL: process.env.BETTERSTACK_URL,
            SENTRY_ORG: process.env.SENTRY_ORG,
            SENTRY_PROJECT: process.env.SENTRY_PROJECT,
            SENTRY_RELEASE: process.env.SENTRY_RELEASE,
            SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT,
            SENTRY_TRACES_SAMPLE_RATE: process.env.SENTRY_TRACES_SAMPLE_RATE,
            SENTRY_PROFILES_SAMPLE_RATE:
                process.env.SENTRY_PROFILES_SAMPLE_RATE,
            SENTRY_ENABLE_LOGS: process.env.SENTRY_ENABLE_LOGS,
            SENTRY_DEBUG: process.env.SENTRY_DEBUG,
            NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
            NEXT_PUBLIC_SENTRY_ENVIRONMENT:
                process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
            NEXT_PUBLIC_SENTRY_RELEASE: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
            NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE:
                process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
            NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE:
                process.env.NEXT_PUBLIC_SENTRY_REPLAYS_SESSION_SAMPLE_RATE,
            NEXT_PUBLIC_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE:
                process.env.NEXT_PUBLIC_SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,
            NEXT_PUBLIC_SENTRY_ENABLE_LOGS:
                process.env.NEXT_PUBLIC_SENTRY_ENABLE_LOGS,
            NEXT_PUBLIC_SENTRY_DEBUG: process.env.NEXT_PUBLIC_SENTRY_DEBUG,
        },
    });
