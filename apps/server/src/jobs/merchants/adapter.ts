import "server-only";

import { randomUUID } from "node:crypto";

import { getInstanceConfig } from "@repo/database/instance-config";
import { merchantCommand } from "@repo/database/merchants/write";
import { configuredFetch } from "@repo/network";
import { z } from "zod";
import { createJobFailureReporter } from "../reporting.js";
import type { JobDefinition } from "../types.js";
import {
    createProviders,
    EnrichmentError,
    type MerchantLogoAdapter,
} from "./providers.ts";
import { createStore } from "./store.ts";
import { enrich } from "./worker.ts";

const configuration = z.object({
    OPENAI_API_KEY: z.string().default(""),
    BRANDFETCH_API_KEY: z.string().default(""),
    BRANDFETCH_CLIENT_ID: z.string().default(""),
    MERCHANT_OPENAI_MODEL: z.string().min(1).default("gpt-5.4-mini"),
    BRANDFETCH_LOGO_CACHE_AUTHORIZED: z.enum(["true", "false"]).default("true"),
});

/** Catalogue matching remains available when paid providers are disabled. */
export async function runMerchants(
    { signal, runId }: Parameters<JobDefinition["run"]>[0],
    options: { logos?: MerchantLogoAdapter } = {},
) {
    signal.throwIfAborted();
    const instance = await getInstanceConfig();
    const parsed = configuration.safeParse({
        ...process.env,
        OPENAI_API_KEY: instance.is_openai_api_enabled
            ? instance.openai_api_key
            : "",
        BRANDFETCH_API_KEY: instance.is_brandfetch_api_enabled
            ? instance.brandfetch_api_key
            : "",
        BRANDFETCH_CLIENT_ID: instance.is_brandfetch_api_enabled
            ? instance.brandfetch_client_id
            : "",
    });
    if (!parsed.success)
        throw new EnrichmentError("invalid_configuration", false, {
            cause: parsed.error,
        });
    const config = parsed.data;
    signal.throwIfAborted();

    return enrich(
        createStore(randomUUID(), merchantCommand),
        createProviders(
            {
                openaiKey: config.OPENAI_API_KEY,
                model: config.MERCHANT_OPENAI_MODEL,
                brandfetchKey: config.BRANDFETCH_API_KEY,
                clientId: config.BRANDFETCH_CLIENT_ID,
                logoCaching: config.BRANDFETCH_LOGO_CACHE_AUTHORIZED === "true",
            },
            configuredFetch,
            options.logos,
        ),
        signal,
        60,
        3,
        createJobFailureReporter(
            "merchant_enrichment",
            { jobId: "merchants", runId },
            [
                config.OPENAI_API_KEY,
                config.BRANDFETCH_API_KEY,
                config.BRANDFETCH_CLIENT_ID,
            ],
        ),
    );
}

/** The core composition supplies licensing-aware shared artwork without coupling jobs to Pro storage. */
export function createMerchantRunner(logos: MerchantLogoAdapter) {
    return (context: Parameters<JobDefinition["run"]>[0]) =>
        runMerchants(context, { logos });
}
