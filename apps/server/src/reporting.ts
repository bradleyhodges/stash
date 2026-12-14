import { serverOptions } from "@repo/observability/instrumentation";
import { captureException, getClient, startSpan } from "@sentry/core";

/** Activate the standalone Node SDK after core has migrated the instance settings. */
export const startReporting = async (): Promise<void> => {
    if (getClient()) return;

    const options = await serverOptions("core");
    if (!options) return;

    const {
        init,
        onUncaughtExceptionIntegration,
        onUnhandledRejectionIntegration,
    } = await import("@sentry/node");

    // Trace only the explicit core operations, excluding the proxy and diagnostic traffic
    init({
        ...options,
        defaultIntegrations: false,
        integrations: [
            ...options.integrations,
            onUncaughtExceptionIntegration(),
            onUnhandledRejectionIntegration(),
        ],
    });
};

/** Preserve the original error for classification without sending administrator log fields. */
export const captureCoreIssue = (error: unknown): void => {
    if (error instanceof Error && getClient()) captureException(error);
};

/** Time a scheduled job or a core handler without including route parameters or job identifiers. */
export const traceCoreOperation = <T>(
    op: "job.run" | "request.handler",
    run: () => T,
): T => (getClient() ? startSpan({ name: op, op }, run) : run());

/** Drain approved reports before closing the instance network and database. */
export const stopReporting = async (): Promise<void> => {
    await getClient()?.close(2000);
};
