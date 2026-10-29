/*
 * This file configures the initialization of Sentry on the client.
 * The config you add here will be used whenever a users loads a page in their browser.
 * https://docs.sentry.io/platforms/javascript/guides/nextjs/
 */

import { init, replayIntegration } from "@sentry/nextjs";

import {
    getClientSampleRates,
    getCommonSentryOptions,
    type ObservabilityOptions,
} from "./config";

export const initializeSentry = (
    options: ObservabilityOptions = { app: "www" },
): ReturnType<typeof init> =>
    init({
        ...getCommonSentryOptions(options),
        ...getClientSampleRates(options),

        // You can remove this option if you're not planning to use the Sentry Session Replay feature:
        integrations: [
            replayIntegration({
                maskAllText: true,
                blockAllMedia: true,
            }),
        ],
    });
