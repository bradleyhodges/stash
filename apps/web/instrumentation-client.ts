import { initializeSentry } from "@repo/observability/client";
import * as Sentry from "@sentry/nextjs";

initializeSentry({
    app: "portal",
    defaultTracesSampleRate: process.env.NODE_ENV === "development" ? 1 : 0.2,
    defaultReplaysSessionSampleRate:
        process.env.NODE_ENV === "development" ? 1 : 0.05,
    defaultReplaysOnErrorSampleRate: 1,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
