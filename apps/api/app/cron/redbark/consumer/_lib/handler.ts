import { authorized } from "./auth.ts";

export interface HandlerDependencies {
    secret: string | undefined;
    run: (
        enqueue: boolean,
        signal: AbortSignal,
    ) => Promise<Record<string, unknown>>;
    report: (error: unknown) => void;
    budgetMs?: number;
    failureCode?: string;
    failureMessage?: string;
}

/** Unauthorized requests never construct credentialed clients or touch the database. */
export async function handle(
    request: Request,
    enqueue: boolean,
    deps: HandlerDependencies,
): Promise<Response> {
    const headers = { "Cache-Control": "no-store" };
    if (!deps.secret || deps.secret.length < 16)
        return Response.json(
            { error: "cron_not_configured" },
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

    if (!authorized(request, deps.secret) && urlSecret !== deps.secret)
        if (!authorized(request, deps.secret))
            return Response.json(
                { error: "unauthorized" },
                { status: 401, headers },
            );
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
                    deps.failureMessage ??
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
            { error: deps.failureCode ?? "redbark_consumer_failed" },
            { status: 503, headers },
        );
    } finally {
        clearTimeout(timer);
        request.signal.removeEventListener("abort", cancel);
    }
}
