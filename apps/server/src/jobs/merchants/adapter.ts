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

const MAX_STAGES_PER_RUN = 60;
const DEFAULT_CONCURRENCY = 3;

const CONFIGURATION_SCHEMA = z.object({
    OPENAI_API_KEY: z.string().default(""),
    BRANDFETCH_API_KEY: z.string().default(""),
    BRANDFETCH_CLIENT_ID: z.string().default(""),
    MERCHANT_OPENAI_MODEL: z.string().min(1).default("gpt-5.4-mini"),
    BRANDFETCH_LOGO_CACHE_AUTHORIZED: z.enum(["true", "false"]).default("true"),
});

type Context = Parameters<JobDefinition["run"]>[0];
type EnrichmentOutcome = Awaited<ReturnType<typeof enrich>>;

/**
 * Run catalogue matching and paid enrichment with the instance's provider settings.
 *
 * @param context - Scheduler cancellation and diagnostic run identity.
 * @param options - The optional licensing-aware shared artwork adapter.
 *
 * @returns Aggregate rule and stage outcomes.
 *
 * @remarks Catalogue matching remains available when paid providers are disabled.
 */
export const runMerchants = async (
    context: Context,
    options: { logos?: MerchantLogoAdapter } = {},
): Promise<EnrichmentOutcome> => {
    const { signal, runId } = context;

    signal.throwIfAborted();
    const instance = await getInstanceConfig();

    // Disabled providers keep their saved credentials out of the effective runner settings
    const parsed = CONFIGURATION_SCHEMA.safeParse({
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
        MAX_STAGES_PER_RUN,
        DEFAULT_CONCURRENCY,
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
};

/**
 * Bind the merchant job to the core's shared artwork adapter.
 *
 * @param logos - The adapter selected by service composition.
 *
 * @returns A scheduler runner that reuses the bound adapter each invocation.
 */
export const createMerchantRunner =
    (
        logos: MerchantLogoAdapter,
    ): ((context: Context) => Promise<EnrichmentOutcome>) =>
    (context: Context): Promise<EnrichmentOutcome> =>
        runMerchants(context, { logos });
