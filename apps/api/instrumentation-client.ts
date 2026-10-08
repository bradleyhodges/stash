import { initializeSentry } from "@repo/observability/client";
import * as Sentry from "@sentry/nextjs";

initializeSentry({
    app: "api",
    defaultTracesSampleRate: process.env.NODE_ENV === "development" ? 1 : 0.1,
    defaultReplaysSessionSampleRate: 0,
    defaultReplaysOnErrorSampleRate: 0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
