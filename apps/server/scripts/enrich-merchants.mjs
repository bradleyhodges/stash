import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { merchantCommand } from "@repo/database/merchants/write";
import { transactionClient } from "@repo/database/transaction";

import {
    createProviders,
    EnrichmentError,
} from "../src/jobs/merchants/providers.ts";
import { createStore } from "../src/jobs/merchants/store.ts";
import { enrich } from "../src/jobs/merchants/worker.ts";

// Explicit operator command; does not rely on a deployed Vercel scheduler.
process.loadEnvFile(
    fileURLToPath(new URL("../../../packages/database/.env", import.meta.url)),
);
const { getInstanceConfig } = await import("@repo/database/instance-config");
const { configuredFetch, closeConfiguredNetwork } = await import(
    "@repo/network"
);
const instance = await getInstanceConfig();
const rounds = Number(
    process.argv.find((arg) => arg.startsWith("--rounds="))?.split("=")[1] ?? 1,
);
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 50)
    throw new Error("rounds must be between 1 and 50");
const onlyNamed = process.argv.includes("--named-only");
const skipLogos = process.argv.includes("--skip-logos");
const onlyLogos = process.argv.includes("--only-logos");
const rulesOnly = process.argv.includes("--rules-only");
if (skipLogos && onlyLogos) throw new Error("Choose only one logo filter");
const concurrency = Number(
    process.argv
        .find((arg) => arg.startsWith("--concurrency="))
        ?.split("=")[1] ?? 3,
);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 12)
    throw new Error("concurrency must be between 1 and 12");
const dailyCap = Number(
    process.argv.find((arg) => arg.startsWith("--daily-cap="))?.split("=")[1] ??
        500,
);
if (!Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > 5000)
    throw new Error("daily-cap must be between 1 and 5000");
const providers = createProviders(
    {
        openaiKey: instance.is_openai_api_enabled
            ? instance.openai_api_key
            : "",
        brandfetchKey: instance.is_brandfetch_api_enabled
            ? instance.brandfetch_api_key
            : "",
        clientId: instance.is_brandfetch_api_enabled
            ? instance.brandfetch_client_id
            : "",
        model: process.env.MERCHANT_OPENAI_MODEL ?? "gpt-5.4-mini",
        logoCaching: process.env.BRANDFETCH_LOGO_CACHE_AUTHORIZED !== "false",
    },
    configuredFetch,
);
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());
try {
    if (process.argv.includes("--prepare"))
        await createStore(randomUUID(), merchantCommand).call(
            "prepare_backfill",
        );
    for (
        let round = 1;
        round <= rounds && !controller.signal.aborted;
        round++
    ) {
        const store = createStore(randomUUID(), merchantCommand);
        if (rulesOnly) {
            const result = await store.call("match_rules", { limit: 200 });
            console.log(JSON.stringify({ round, ...result }));
            if (!result.remaining || result.processed === 0) break;
            continue;
        }
        const filtered = {
            call: (action, data = {}) =>
                store.call(
                    action,
                    action === "claim"
                        ? {
                              ...data,
                              only_named: onlyNamed,
                              skip_logos: skipLogos,
                              only_logos: onlyLogos,
                          }
                        : action === "reserve"
                          ? { ...data, daily_cap: dailyCap }
                          : data,
                ),
        };
        const result = await enrich(
            filtered,
            providers,
            AbortSignal.any([controller.signal, AbortSignal.timeout(240_000)]),
            concurrency * 20,
            concurrency,
        );
        console.log(JSON.stringify({ round, ...result }));
        if (result.stopReason) {
            process.exitCode = 1;
            break;
        }
        if (!result.processed && !result.rulesRemaining) break;
    }
} catch (error) {
    if (error instanceof EnrichmentError) console.error(error.code);
    console.error(
        "Merchant enrichment stopped; inspect merchant_enrichment_job.last_error. No raw provider data logged.",
    );
    process.exitCode = 1;
} finally {
    await closeConfiguredNetwork();
    await transactionClient().end();
}
