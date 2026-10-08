import { captureSentryException } from "@repo/observability/error";
import type { NextRequest } from "next/server";
import { env } from "@/env";

const captureHealthcheckError = (error: unknown, operation: string) =>
    captureSentryException(error, {
        level: "warning",
        tags: {
            feature: "portal.healthcheck",
            operation,
        },
    });

export const GET = async (request: NextRequest) => {
    try {
        // Check that the authentication key is given in the url
        const authKey = request.nextUrl.searchParams.get("authKey");
        const healthcheckAuthKey = env.SECRET_HEALTHCHECK_AUTH_KEY;
        if (!healthcheckAuthKey)
            return new Response("Service Unavailable", { status: 503 });

        if (!authKey || authKey !== healthcheckAuthKey)
            return new Response("Unauthorized", { status: 401 });

        // if (error) {
        //     captureHealthcheckError(error, "database_probe");
        //     return new Response("Internal Server Error", { status: 500 });
        // }
    } catch (error) {
        captureHealthcheckError(error, "request");
        return new Response("Internal Server Error", { status: 500 });
    }

    // Return the health status
    return new Response("OK", { status: 200 });
};
