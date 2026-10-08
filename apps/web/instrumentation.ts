import { initializeSentry } from "@repo/observability/instrumentation";
import * as Sentry from "@sentry/nextjs";

export const register = async () =>
    initializeSentry({
        app: "portal",
        defaultTracesSampleRate:
            process.env.NODE_ENV === "development" ? 1 : 0.2,
        defaultProfilesSampleRate:
            process.env.NODE_ENV === "development" ? 1 : 0.1,
    });

export const onRequestError = Sentry.captureRequestError;
