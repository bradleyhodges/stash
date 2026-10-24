import { databaseReady, healthAuthorized } from "@repo/database/health";
import { env } from "@/env";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
    const headers = { "Cache-Control": "private, no-store" };
    try {
        if (!env.DATABASE_URL)
            return new Response("Service Unavailable", {
                status: 503,
                headers,
            });

        await databaseReady();
        return new Response("OK", { headers });
    } catch (error) {
        console.error("Database not ready: ", error);
        return new Response("Service Unavailable", { status: 503, headers });
    }
}
