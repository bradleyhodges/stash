import { init } from "@sentry/nextjs";
import { registerOTel } from "@vercel/otel";
import {
    getCommonSentryOptions,
    getServerSampleRates,
    type ObservabilityOptions,
} from "./config";

/**
 * Initializes server telemetry with the integrations supported by the current runtime.
 *
 * @param options - The app identifier and fallback sampling rates.
 */
export const initializeSentry = async (
    options: ObservabilityOptions = { app: "www" },
): Promise<void> => {
    const commonOptions = getCommonSentryOptions(options);

    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { profilesSampleRate } = getServerSampleRates(options);
        const integrations = [];

        // Load the native profiling dependency only when Node.js will sample profiles
        if (profilesSampleRate > 0) {
            const { nodeProfilingIntegration } = await import(
                "@sentry/profiling-node"
            );
            integrations.push(nodeProfilingIntegration());
        }

        init({
            ...commonOptions,
            profileSessionSampleRate: profilesSampleRate,
            profileLifecycle: "trace",
            integrations,
        });
    }

    if (process.env.NEXT_RUNTIME === "edge") init(commonOptions);

    registerOTel();
};
