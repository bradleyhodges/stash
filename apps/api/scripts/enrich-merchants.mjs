import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
    createProviders,
    EnrichmentError,
} from "../app/cron/merchants/_lib/providers.ts";
import { createStore } from "../app/cron/merchants/_lib/store.ts";
import { enrich } from "../app/cron/merchants/_lib/worker.ts";

// Explicit operator command; does not rely on a deployed Vercel scheduler.
process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
const rounds = Number(
    process.argv.find((arg) => arg.startsWith("--rounds="))?.split("=")[1] ?? 1,
);
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 50)
    throw new Error("rounds must be between 1 and 50");
const onlyNamed = process.argv.includes("--named-only");
for (const key of [
    "OPENAI_API_KEY",
    "BRANDFETCH_API_KEY",
    "BRANDFETCH_CLIENT_ID",
    "SUPABASE_SECRET_KEY",
]) {
    if (!process.env[key]) throw new Error(`Missing ${key}`);
}
const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
);
const providers = createProviders({
    openaiKey: process.env.OPENAI_API_KEY,
    brandfetchKey: process.env.BRANDFETCH_API_KEY,
    clientId: process.env.BRANDFETCH_CLIENT_ID,
    model: process.env.MERCHANT_OPENAI_MODEL ?? "gpt-5.4-mini",
    logoCaching: process.env.BRANDFETCH_LOGO_CACHE_AUTHORIZED === "true",
});
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
try {
    for (
        let round = 1;
        round <= rounds && !controller.signal.aborted;
        round++
    ) {
        const store = createStore(db, randomUUID());
        const filtered = {
            call: (action, data = {}) =>
                store.call(
                    action,
                    action === "claim"
                        ? { ...data, only_named: onlyNamed }
                        : data,
                ),
        };
        const result = await enrich(
            filtered,
            providers,
            AbortSignal.any([controller.signal, AbortSignal.timeout(240_000)]),
            60,
            3,
        );
        console.log(JSON.stringify({ round, ...result }));
        if (result.failed) {
            process.exitCode = 1;
            break;
        }
        if (!result.processed) break;
    }
} catch (error) {
    if (error instanceof EnrichmentError) console.error(error.code);
    console.error(
        "Merchant enrichment stopped; inspect merchant_enrichment_job.last_error. No raw provider data logged.",
    );
    process.exitCode = 1;
}
