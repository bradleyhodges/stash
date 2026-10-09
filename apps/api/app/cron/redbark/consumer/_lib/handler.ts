import { env } from "@/env.ts";
import { authorized } from "./auth.ts";

export interface HandlerDependencies {
    secret: string | undefined;
    run: (
        enqueue: boolean,
        signal: AbortSignal,
    ) => Promise<Record<string, unknown>>;
    report: (error: unknown) => void;
    budgetMs?: number;
}

/** Unauthorized requests never construct credentialed clients or touch the database. */
export async function handle(
    request: Request,
    enqueue: boolean,
    deps: HandlerDependencies,
): Promise<Response> {
    const isDeployedToVercel = env.VERCEL_URL !== undefined;
    const headers = { "Cache-Control": "no-store" };
    if (isDeployedToVercel) {
        if (!deps.secret || deps.secret.length < 16)
            return Response.json(
                { error: "cron_not_configured" },
                { status: 503, headers },
            );
        if (!authorized(request, deps.secret))
            return Response.json(
                { error: "unauthorized" },
                { status: 401, headers },
            );
    }
    const controller = new AbortController();
    const cancel = () => controller.abort();
    request.signal.addEventListener("abort", cancel, { once: true });
    if (request.signal.aborted) cancel();
    const timer = setTimeout(cancel, deps.budgetMs ?? 240_000);
    try {
        const result = await deps.run(enqueue, controller.signal);
        const failure =
            Number(result.failed ?? 0) > 0 || Number(result.failures ?? 0) > 0;
        if (failure)
            deps.report(
                new Error(
                    "Redbark consumer recorded failed tasks; inspect redbark_consumer_health.",
                ),
            );
        return Response.json(result, {
            status: failure ? 503 : result.status === "pending" ? 202 : 200,
            headers,
        });
    } catch (error) {
        deps.report(error);
        return Response.json(
            { error: "redbark_consumer_failed" },
            { status: 503, headers },
        );
    } finally {
        clearTimeout(timer);
        request.signal.removeEventListener("abort", cancel);
    }
}
