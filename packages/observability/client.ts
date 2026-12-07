import { init, replayIntegration } from "@sentry/nextjs";
import {
    getClientSampleRates,
    getCommonSentryOptions,
    type ObservabilityOptions,
} from "./config";

/**
 * Initializes browser telemetry with replay text masked and media blocked.
 *
 * @param options - The app identifier and fallback sampling rates.
 *
 * @returns The browser Sentry client, when initialization enables one.
 */
export const initializeSentry = (
    options: ObservabilityOptions = { app: "www" },
): ReturnType<typeof init> =>
    init({
        ...getCommonSentryOptions(options),
        ...getClientSampleRates(options),

        integrations: [
            replayIntegration({
                maskAllText: true,
                blockAllMedia: true,
            }),
        ],
    });
