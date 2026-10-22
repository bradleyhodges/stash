import { databaseReady, healthAuthorized } from "@repo/database/health";
import { env } from "@/env";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
    const headers = { "Cache-Control": "private, no-store" };
    if (!env.SECRET_HEALTHCHECK_AUTH_KEY)
        return new Response("Service Unavailable", { status: 503, headers });
    if (!healthAuthorized(request, env.SECRET_HEALTHCHECK_AUTH_KEY))
        return new Response("Unauthorized", { status: 401, headers });
    try {
        await databaseReady();
        return new Response("OK", { headers });
    } catch {
        return new Response("Service Unavailable", { status: 503, headers });
    }
}
