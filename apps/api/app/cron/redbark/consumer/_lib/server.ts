import "server-only";
import { randomUUID } from "node:crypto";
import { redbarkCommand } from "@repo/database/redbark/commands";
import { captureSentryException } from "@repo/observability/error";
import { RedbarkClient } from "@repo/redbark";
import { z } from "zod";
import { handle } from "./handler.ts";
import { ConsumerError } from "./model.ts";
import { createStore } from "./store.ts";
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
    DATABASE_URL: z.string().min(1),
});

/** Lazy configuration allows builds and unrelated routes to work before cron provisioning. */
export function consumerRoute(request: Request, enqueue: boolean) {
    return handle(request, enqueue, {
        secret: process.env.CRON_SECRET,
        async run(enqueue, signal) {
            const parsed = configSchema.safeParse({
                REDBARK_API_KEY: process.env.REDBARK_API_KEY,
                REDBARK_API_BASE_URL: process.env.REDBARK_API_BASE_URL,
                DATABASE_URL: process.env.DATABASE_URL,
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
            return consume({
                client,
                store: createStore(randomUUID(), redbarkCommand),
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
