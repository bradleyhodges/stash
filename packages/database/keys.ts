import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod/v4";

export const keys = () =>
    createEnv({
        server: {
            SUPABASE_SECRET_KEY: z.string().min(1).startsWith("sb_secret_"),
        },
        client: {
            NEXT_PUBLIC_SUPABASE_PASSKEYS_ENABLED: z
                .enum(["true", "false"])
                .optional(),
            NEXT_PUBLIC_SUPABASE_URL: z.url().min(1).startsWith("https://"),
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
                .string()
                .min(1)
                .startsWith("sb_publishable_"),
        },
        runtimeEnv: {
            NEXT_PUBLIC_SUPABASE_PASSKEYS_ENABLED:
                process.env.NEXT_PUBLIC_SUPABASE_PASSKEYS_ENABLED,
            SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
            NEXT_PUBLIC_SUPABASE_URL:
                process.env.NEXT_PUBLIC_SUPABASE_URL ??
                process.env.SUPABASE_URL,
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
                process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
                process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        },
    });
