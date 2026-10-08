import "server-only";
import { randomUUID } from "node:crypto";
import { captureSentryException } from "@repo/observability/error";
import { RedbarkClient } from "@repo/redbark";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { handle } from "./handler.ts";
import { ConsumerError } from "./model.ts";
import { type ConsumerDatabase, createStore } from "./store.ts";
import { consume } from "./worker.ts";

const configSchema = z.object({
    REDBARK_API_KEY: z.string().min(1),
    REDBARK_API_BASE_URL: z
        .url()
        .refine((value) => {
            const url = new URL(value);
            return (
                url.origin === "https://api.redbark.com" &&
                /^\/v2\/?$/.test(url.pathname) &&
                !url.search &&
                !url.hash &&
                !url.username &&
                !url.password
            );
        })
        .default("https://api.redbark.com/v2"),
    SUPABASE_SECRET_KEY: z.string().startsWith("sb_secret_"),
    SUPABASE_URL: z.url().refine((value) => {
        const url = new URL(value);
        return (
            url.protocol === "https:" &&
            !url.username &&
            !url.password &&
            !url.search &&
            !url.hash
        );
    }),
});

/** Lazy configuration allows builds and unrelated routes to work before cron provisioning. */
export function consumerRoute(request: Request, enqueue: boolean) {
    return handle(request, enqueue, {
        secret: process.env.CRON_SECRET,
        async run(enqueue, signal) {
            const parsed = configSchema.safeParse({
                REDBARK_API_KEY: process.env.REDBARK_API_KEY,
                REDBARK_API_BASE_URL: process.env.REDBARK_API_BASE_URL,
                SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
                SUPABASE_URL:
                    process.env.NEXT_PUBLIC_SUPABASE_URL ??
                    process.env.SUPABASE_URL,
            });
            if (!parsed.success)
                throw new ConsumerError("invalid_configuration");
            const config = parsed.data;
            const client = new RedbarkClient({
                apiKey: config.REDBARK_API_KEY,
                baseUrl: config.REDBARK_API_BASE_URL,
                timeoutMs: 30_000,
                maxRetries: 0,
            });
            const db = createClient<ConsumerDatabase>(
                config.SUPABASE_URL,
                config.SUPABASE_SECRET_KEY,
                {
                    auth: {
                        persistSession: false,
                        autoRefreshToken: false,
                        detectSessionInUrl: false,
                    },
                    global: {
                        fetch: (url, init) =>
                            fetch(url, {
                                ...init,
                                cache: "no-store",
                                redirect: "error",
                            }),
                    },
                },
            );
            return consume({
                client,
                store: createStore(db, randomUUID()),
                baseUrl: config.REDBARK_API_BASE_URL,
                enqueue,
                signal,
            });
        },
        report(error) {
            // Never send API payloads, Supabase error details or request headers to telemetry.
            const code =
                error instanceof ConsumerError ? error.code : "consumer_failed";
            captureSentryException(new Error(`Redbark consumer: ${code}`), {
                tags: { feature: "redbark.consumer", code },
            });
        },
    });
}
