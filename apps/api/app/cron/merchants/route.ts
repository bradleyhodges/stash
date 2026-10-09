import "server-only";
import { randomUUID } from "node:crypto";
import type { Database } from "@repo/database/types/supabase";
import { captureSentryException } from "@repo/observability/error";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { authorized } from "../redbark/consumer/_lib/auth.ts";
import { createProviders, EnrichmentError } from "./_lib/providers.ts";
import { createStore } from "./_lib/store.ts";
import { enrich } from "./_lib/worker.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const configuration = z.object({
    OPENAI_API_KEY: z.string().min(1),
    BRANDFETCH_API_KEY: z.string().min(1),
    BRANDFETCH_CLIENT_ID: z.string().min(1),
    MERCHANT_OPENAI_MODEL: z.string().min(1).default("gpt-5.4-mini"),
    BRANDFETCH_LOGO_CACHE_AUTHORIZED: z
        .enum(["true", "false"])
        .default("false"),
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

/** Independent, authenticated drain; provider latency never blocks Redbark ingestion. */
export async function GET(request: Request) {
    const headers = { "cache-control": "private, no-store" };
    const secret = process.env.CRON_SECRET;
    if (!secret)
        return Response.json(
            { error: "not_configured" },
            { status: 503, headers },
        );
    if (!authorized(request, secret))
        return Response.json(
            { error: "unauthorized" },
            { status: 401, headers },
        );
    try {
        const parsed = configuration.safeParse({
            ...process.env,
            SUPABASE_URL:
                process.env.NEXT_PUBLIC_SUPABASE_URL ??
                process.env.SUPABASE_URL,
        });
        if (!parsed.success) throw new EnrichmentError("invalid_configuration");
        const config = parsed.data;
        const db = createClient<Database>(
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
        const result = await enrich(
            createStore(db, randomUUID()),
            createProviders({
                openaiKey: config.OPENAI_API_KEY,
                model: config.MERCHANT_OPENAI_MODEL,
                brandfetchKey: config.BRANDFETCH_API_KEY,
                clientId: config.BRANDFETCH_CLIENT_ID,
                logoCaching: config.BRANDFETCH_LOGO_CACHE_AUTHORIZED === "true",
            }),
            AbortSignal.any([request.signal, AbortSignal.timeout(240_000)]),
            60,
            3,
        );
        if (result.failed)
            captureSentryException(
                new Error("Merchant enrichment: provider_failure"),
                { tags: { feature: "merchant.enrichment" } },
            );
        return Response.json(result, {
            status: result.failed ? 503 : 200,
            headers,
        });
    } catch (error) {
        const code =
            error instanceof EnrichmentError ? error.code : "enrichment_failed";
        captureSentryException(new Error(`Merchant enrichment: ${code}`), {
            tags: { feature: "merchant.enrichment", code },
        });
        return Response.json({ error: code }, { status: 503, headers });
    }
}
