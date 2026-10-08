import { createSupabaseServiceClient } from "@repo/database";
import { captureSentryException } from "@repo/observability/error";
import type { NextRequest } from "next/server";
import { env } from "@/env";

export const GET = async (request: NextRequest): Promise<Response> => {
    // Check that the authentication key is given in the url
    const authKey = request?.nextUrl?.searchParams?.get("authKey");
    const healthcheckAuthKey = env.SECRET_HEALTHCHECK_AUTH_KEY;
    if (!healthcheckAuthKey) {
        return new Response("Service Unavailable", { status: 503 });
    }
    if (!authKey || authKey !== healthcheckAuthKey)
        return new Response("Unauthorized", { status: 401 });

    try {
        // Database health check
        const supabase = await createSupabaseServiceClient();
        const { data, error } = await supabase
            .from("User")
            .select("id")
            .limit(1)
            .single();
        if (error || !data) {
            console.error("❌ [healthz] Database health check failed:", error);
            captureSentryException(
                error ?? new Error("Database health check returned no data"),
                {
                    tags: {
                        feature: "api.healthz",
                        operation: "database_check",
                    },
                },
            );
            return new Response("Internal Server Error", { status: 500 });
        }
    } catch (error) {
        console.error("❌ [healthz] Health check exception caught:", error);
        captureSentryException(error, {
            tags: {
                feature: "api.healthz",
                operation: "health_check",
            },
        });
        return new Response("Internal Server Error", { status: 500 });
    }

    return new Response("OK", { status: 200 });
};
