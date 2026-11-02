import { databaseReady } from "@repo/database/health";

export const dynamic = "force-dynamic";

/** Verify the web process and database without exposing connection details or requiring a session. */
export const GET = async (): Promise<Response> => {
    const headers = { "Cache-Control": "private, no-store" };
    try {
        await databaseReady();

        return new Response("OK", { headers });
    } catch {
        console.error(
            JSON.stringify({
                level: "warn",
                event: "web_database_unavailable",
            }),
        );

        return new Response("Service Unavailable", { status: 503, headers });
    }
};
