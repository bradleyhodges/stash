"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactElement, useState } from "react";
import { useCsrf } from "@/app/context/csrf-provider";
import {
    proQueryKey,
    serviceHeaders,
    serviceJson,
    usePro,
} from "@/lib/instance-services/client";
import {
    confirmedEntitlements,
    proStatusSchema,
} from "@/lib/instance-services/contracts";
import { instanceEntitlementsQueryKey } from "@/lib/instance-services/entitlements";
import {
    ServiceRequestError,
    serviceMessage,
} from "@/lib/instance-services/errors";
import {
    useServiceAccess,
    useServiceTask,
} from "@/lib/instance-services/use-service-task";
import { settingsAccessDenied } from "@/lib/notifications/settings-response";
import styles from "../../../wealth/shared/workspace-motion.module.css";
import { ConfigSectionContent, ConfigSectionHeader } from "../config-section";
import { ProActivation } from "./activation";
import { ProStatusSummary } from "./status";

/** Manages Pro activation and status while keeping credentials out of the query cache. */
export const ProPanel = (): ReactElement => {
    const client = useQueryClient();
    const { csrfToken } = useCsrf();
    const task = useServiceTask();
    const [blocked, setBlocked] = useState(false);
    const query = usePro(!blocked);
    const denied = useServiceAccess(
        [query.error, task.error],
        task.abort,
        blocked,
    );
    if (denied && !blocked) setBlocked(true);
    const [message, setMessage] = useState("");

    /** Submit a sealed activation and update member features only from the confirmed status. */
    const activate = async (
        productKey: string,
        replacePending: boolean = false,
    ): Promise<void> => {
        setMessage("");
        try {
            const status = await task.run(async (signal) => {
                if (!isSecureRecoveryOrigin(location.origin))
                    throw new ServiceRequestError(
                        400,
                        "insecure_pro_activation_transport",
                    );
                const { credentialRecipient, sealCredentials } = await import(
                    "@repo/shared/recovery-key-transport.ts"
                );
                signal.throwIfAborted();
                const headers = serviceHeaders(csrfToken);
                const recipient = await serviceJson(
                    await fetch("/_core/admin/pro/activate/recipient", {
                        method: "POST",
                        signal,
                        headers,
                        cache: "no-store",
                        body: "{}",
                    }),
                    credentialRecipient,
                );
                const sealed = await sealCredentials(
                    "pro-activation",
                    recipient,
                    {
                        productKey,
                        ...(replacePending ? { replacePending: true } : {}),
                    },
                );
                signal.throwIfAborted();

                return serviceJson(
                    await fetch("/_core/admin/pro/activate", {
                        method: "POST",
                        signal,
                        headers,
                        body: JSON.stringify(sealed),
                    }),
                    proStatusSchema,
                );
            });
            await client.cancelQueries({ queryKey: proQueryKey });
            await client.cancelQueries({
                queryKey: instanceEntitlementsQueryKey,
            });
            task.ensureActive();
            client.setQueryData(proQueryKey, status);
            client.setQueryData(
                instanceEntitlementsQueryKey,
                confirmedEntitlements(status),
            );
            void client.invalidateQueries({
                queryKey: instanceEntitlementsQueryKey,
            });
            setMessage("Stash Pro activation confirmed.");
            void client.invalidateQueries({
                queryKey: ["application-settings"],
            });
        } catch (cause) {
            if (
                !settingsAccessDenied(cause) &&
                !(
                    cause instanceof ServiceRequestError &&
                    cause.serviceCode === "cancelled"
                )
            )
                void query.refetch();
            throw cause;
        }
    };
    if (denied)
        return (
            <p role="alert">
                Your administrator access is no longer available. Reload the
                page to continue.
            </p>
        );
    if (query.isPending)
        return (
            <p role="status" className="flex items-center gap-2 py-6">
                <Spinner className="size-4" />
                Loading Stash Pro…
            </p>
        );
    if (!query.data)
        return (
            <div role="alert" className="space-y-3">
                <p>
                    {serviceMessage(
                        query.error,
                        "Stash Pro could not be loaded. Try again.",
                    )}
                </p>

                <Button
                    variant="secondary"
                    disabled={query.isFetching}
                    onClick={() => {
                        void query.refetch();
                    }}
                >
                    Try again
                </Button>
            </div>
        );

    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <ConfigSectionHeader
                title="Stash Pro"
                description="Activate this instance and review its confirmed features and service status."
            />

            <ConfigSectionContent>
                <div className="mb-5 flex justify-end">
                    <Button
                        variant="secondary"
                        disabled={query.isFetching || task.busy}
                        onClick={() => {
                            void query.refetch();
                        }}
                    >
                        Refresh Pro status
                    </Button>
                </div>

                {query.error && (
                    <p role="alert" className="mb-4 text-sm">
                        {serviceMessage(
                            query.error,
                            "The latest status could not be loaded. Showing the last confirmed information.",
                        )}
                    </p>
                )}

                <ProStatusSummary status={query.data} />

                {task.error && (
                    <p
                        role="alert"
                        className="mt-4 text-sm text-red-700 dark:text-red-400"
                    >
                        {serviceMessage(
                            task.error,
                            "Activation could not be confirmed. Keep this key and try again; retrying the same key is safe.",
                        )}
                    </p>
                )}

                {message && (
                    <p role="status" className="mt-4 text-sm text-primary">
                        {message}
                    </p>
                )}

                <ProActivation busy={task.busy} activate={activate} />
            </ConfigSectionContent>
        </div>
    );
};
