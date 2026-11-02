import { init } from "@sentry/nextjs";
import { registerOTel } from "@vercel/otel";

import type { ObservabilityOptions } from "./config";
import { getCommonSentryOptions, getServerSampleRates } from "./config";

export const initializeSentry = async (
    options: ObservabilityOptions = { app: "www" },
) => {
    const commonOptions = getCommonSentryOptions(options);

    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { profilesSampleRate } = getServerSampleRates(options);
        const integrations = [];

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

    if (process.env.NEXT_RUNTIME === "edge") {
        init(commonOptions);
    }

    registerOTel();
};
