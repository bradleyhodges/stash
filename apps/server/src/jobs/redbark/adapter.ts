import "server-only";

import { randomUUID } from "node:crypto";

import { getInstanceConfig } from "@repo/database/instance-config";
import { redbarkCommand } from "@repo/database/redbark/commands";
import { configuredFetch } from "@repo/network";
import { RedbarkClient } from "@repo/redbark";
import { z } from "zod";

import type { JobDefinition } from "../types.js";
import { ConsumerError } from "./model.ts";
import { createStore } from "./store.ts";
import { consume } from "./worker.ts";

const configuration = z.object({
    apiKey: z.string().min(1),
    baseUrl: z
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
});

/** Retain the domain lease and checkpoints underneath the scheduler's shared group. */
export async function runRedbark(
    enqueue: boolean,
    { signal }: Parameters<JobDefinition["run"]>[0],
) {
    signal.throwIfAborted();
    const instance = await getInstanceConfig();
    if (!instance.redbark_api_key)
        return { status: "complete", skippedReason: "not_configured" };
    const parsed = configuration.safeParse({
        apiKey: instance.redbark_api_key,
        baseUrl: process.env.REDBARK_API_BASE_URL,
    });
    if (!parsed.success) throw new ConsumerError("invalid_configuration");
    signal.throwIfAborted();
    const client = new RedbarkClient({
        apiKey: parsed.data.apiKey,
        baseUrl: parsed.data.baseUrl,
        timeoutMs: instance.is_network_api_request_timeout_secs * 1000,
        maxRetries: 0,
        fetch: configuredFetch,
    });

    return consume({
        client,
        store: createStore(randomUUID(), redbarkCommand),
        baseUrl: parsed.data.baseUrl,
        enqueue,
        signal,
    });
}
