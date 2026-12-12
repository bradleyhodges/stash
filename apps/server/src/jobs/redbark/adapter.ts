import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { getInstanceConfig } from "@repo/database/instance-config";
import { redbarkCommand } from "@repo/database/redbark/commands";
import { configuredFetch } from "@repo/network";
import { RedbarkClient } from "@repo/redbark";
import { z } from "zod";
import { createJobFailureReporter } from "../reporting.js";
import type { JobDefinition } from "../types.js";
import { ConsumerError } from "./model.ts";
import { createStore } from "./store.ts";
import { consume } from "./worker.ts";

const REDBARK_ORIGIN = "https://api.redbark.com";
const DEFAULT_BASE_URL = `${REDBARK_ORIGIN}/v2`;
// Reserve the last 30 seconds of the four-minute job for checkpointing and lease release
const IMPORT_BUDGET_MS = 210_000;

const CONFIGURATION_SCHEMA = z.object({
    apiKey: z.string().min(1),
    baseUrl: z
        .url()
        .refine((value) => {
            const url = new URL(value);

            return (
                url.origin === REDBARK_ORIGIN &&
                /^\/v2\/?$/.test(url.pathname) &&
                !url.search &&
                !url.hash &&
                !url.username &&
                !url.password
            );
        })
        .default(DEFAULT_BASE_URL),
});

type RunOutcome = Awaited<ReturnType<typeof consume>> & {
    skippedReason?: string;
};

/**
 * Run Redbark discovery or drain its saved work using the instance credential.
 *
 * @param enqueue - Enables new discovery when the persisted queue permits it.
 * @param context - The scheduler's cancellation and diagnostic run identity.
 *
 * @returns The worker outcome or a skip before claiming work when no key is configured.
 *
 * @throws {ConsumerError} If the configuration could send credentials off the official API.
 */
export const runRedbark = async (
    enqueue: boolean,
    context: Parameters<JobDefinition["run"]>[0],
): Promise<RunOutcome> => {
    const { signal, runId } = context;
    const budget = AbortSignal.timeout(IMPORT_BUDGET_MS);

    signal.throwIfAborted();
    const instance = await getInstanceConfig();
    if (!instance.redbark_api_key)
        return { status: "complete", skippedReason: "not_configured" };

    // Validate the destination before constructing a credentialed client
    const parsed = CONFIGURATION_SCHEMA.safeParse({
        apiKey: instance.redbark_api_key,
        baseUrl: process.env.REDBARK_API_BASE_URL,
    });
    if (!parsed.success)
        throw new ConsumerError("invalid_configuration", {
            cause: parsed.error,
        });
    signal.throwIfAborted();
    const client = new RedbarkClient({
        apiKey: parsed.data.apiKey,
        baseUrl: parsed.data.baseUrl,
        timeoutMs: instance.is_network_api_request_timeout_secs * 1000,
        maxRetries: 0,
        fetch: configuredFetch,
    });

    // Carry both credential hashes so the worker can respect older persisted cooldowns
    return consume({
        client,
        credentialId: createHash("sha512")
            .update(parsed.data.apiKey)
            .digest("hex"),
        legacyCredentialId: createHash("sha256")
            .update(parsed.data.apiKey)
            .digest("hex"),
        store: createStore(randomUUID(), redbarkCommand),
        baseUrl: parsed.data.baseUrl,
        enqueue,
        signal,
        budget,
        reportFailure: createJobFailureReporter(
            "redbark_import",
            { jobId: enqueue ? "redbark-snapshot" : "redbark-drain", runId },
            [parsed.data.apiKey],
        ),
    });
};
