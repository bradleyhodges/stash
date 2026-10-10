import "server-only";
import { randomUUID } from "node:crypto";
import { merchantCommand } from "@repo/database/merchants/write";
import { captureSentryException } from "@repo/observability/error";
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
    BRANDFETCH_LOGO_CACHE_AUTHORIZED: z.enum(["true", "false"]).default("true"),
    DATABASE_URL: z.string().min(1),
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

    // Try to get the secret from the url parameter ?secret
    const url = new URL(request.url);
    const urlSecret = url.searchParams.get("secret");
    if (!urlSecret)
        return Response.json(
            { error: "secret_required" },
            { status: 400, headers },
        );

    if (!authorized(request, secret) && urlSecret !== secret)
        return Response.json(
            { error: "unauthorized" },
            { status: 401, headers },
        );
    try {
        const parsed = configuration.safeParse({
            ...process.env,
        });
        if (!parsed.success) throw new EnrichmentError("invalid_configuration");
        const config = parsed.data;
        const result = await enrich(
            createStore(randomUUID(), merchantCommand),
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
