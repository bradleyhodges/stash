import { initializeSentry } from "@repo/observability/client";
import { captureRouterTransitionStart } from "@sentry/nextjs";

void initializeSentry();

export const onRouterTransitionStart = captureRouterTransitionStart;
