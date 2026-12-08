"use client";

import StashPro from "@repo/design-system/branding/stash/stash-pro@colour.svg";
import { Button } from "@repo/design-system/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { IconKey } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import { type ReactElement, useState } from "react";
import MountainsBackgroundImage from "@/app/assets/img/art/pro-mountains-bg.png";
import { useCsrf } from "@/app/context/csrf-provider";
import {
    proQueryKey,
    serviceHeaders,
    serviceJson,
    usePro,
} from "@/lib/instance-services/client";
import {
    confirmedEntitlements,
    type ProStatus,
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
import motion from "../../../wealth/shared/workspace-motion.module.css";
import { ProActivation } from "./activation";
import { Pricing } from "./pricing";
import { ProStatusSummary } from "./status";
import { WhatsIncluded } from "./whats-included";

/** Manages Pro activation and status while keeping credentials out of the query cache. */
export const ProPanel = (): ReactElement => {
    const client = useQueryClient();
    const { csrfToken } = useCsrf();
    const task = useServiceTask();
    const [blocked, setBlocked] = useState(false);
    const [message, setMessage] = useState("");
    const [action, setAction] = useState<"activate" | "check" | null>(null);
    const query = usePro(!blocked);

    // Keep access revoked even after the shared hook removes the failed query
    const denied = useServiceAccess(
        [query.error, task.error],
        task.abort,
        blocked,
    );
    if (denied && !blocked) setBlocked(true);

    /**
     * Update administrator status and member entitlements from a completed operation.
     *
     * @param status - Credential-free status returned by the Core service.
     * @param signal - The settings view's lifetime and administrator access signal.
     */
    const publishStatus = async (
        status: ProStatus,
        signal: AbortSignal,
    ): Promise<void> => {
        // Cancel reads started before the operation so they cannot overwrite its result
        await Promise.all([
            client.cancelQueries({ queryKey: proQueryKey }),
            client.cancelQueries({ queryKey: instanceEntitlementsQueryKey }),
        ]);
        signal.throwIfAborted();

        client.setQueryData(proQueryKey, status);
        client.setQueryData(
            instanceEntitlementsQueryKey,
            confirmedEntitlements(status),
        );
        void client.invalidateQueries({
            queryKey: instanceEntitlementsQueryKey,
        });
    };

    /** Ask Core to validate its saved licence credential with the hosted service. */
    const check = async (): Promise<void> => {
        setAction("check");
        setMessage("");

        try {
            await task.run(async (signal) => {
                const status = await serviceJson(
                    await fetch("/_core/admin/pro/check", {
                        method: "POST",
                        signal,
                        headers: serviceHeaders(csrfToken),
                        cache: "no-store",
                        body: "{}",
                    }),
                    proStatusSchema,
                );

                await publishStatus(status, signal);
            });
        } catch {
            // The shared task exposes a safe error alongside the last saved status
        }
    };

    /**
     * Publish only confirmed entitlements to the member-facing branding cache.
     *
     * @param productKey - Validated key held by the open activation form.
     * @param replacePending - Whether the administrator approved replacing a pending request.
     */
    const activate = async (
        productKey: string,
        replacePending: boolean = false,
    ): Promise<void> => {
        setAction("activate");
        setMessage("");
        try {
            await task.run(async (signal) => {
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

                const status = await serviceJson(
                    await fetch("/_core/admin/pro/activate", {
                        method: "POST",
                        signal,
                        headers,
                        body: JSON.stringify(sealed),
                    }),
                    proStatusSchema,
                );

                await publishStatus(status, signal);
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
                    onClick={() => void query.refetch()}
                >
                    Try again
                </Button>
            </div>
        );

    // Keep cached features visible if a background refresh fails
    const status = query.data;
    const offer =
        !query.error &&
        status.state === "unconfigured" &&
        status.instanceId === null &&
        status.issue === null &&
        status.features.length === 0;

    return (
        <div
            className={cn("@container mt-0! space-y-5 p-0!", motion.section)}
            data-slot="panel"
        >
            <section
                style={
                    {
                        "--mountains-image": `url("${MountainsBackgroundImage.src}")`,
                    } as React.CSSProperties
                }
                className="grid gap-4 rounded-(--radius-2xl,18px) bg-kumo-tint p-4 @3xl:min-h-[clamp(20rem,28cqw,25rem)] @3xl:grid-cols-[minmax(0,1fr)_clamp(21rem,32%,26rem)] @3xl:gap-8 @3xl:p-[clamp(1.5rem,2.6cqw,2.5rem)] @3xl:[background:linear-gradient(to_bottom,#e8f1ff_0%,transparent_48%),var(--mountains-image)_center_bottom/100%_auto_no-repeat,linear-gradient(#e8f1ff_20%,#c0dbff_60%,#164697)]"
                aria-label="Stash Pro"
            >
                {/* Main content */}

                <div className="-mx-4 -mt-4 mb-0 rounded-(--radius-2xl,18px) rounded-b-none p-[1.5rem_1.5rem_clamp(8.5rem,29cqw,14rem)] text-[#10131c] [background:linear-gradient(to_bottom,#e8f1ff_0%,#eff6ff_43%,transparent_70%),var(--mountains-image)_center_bottom/auto_75%_no-repeat,#e8f1ff] @3xl:m-0 @3xl:p-[0.5rem_0_7rem_0.75rem] @3xl:[background:none]">
                    <h2>
                        <Image
                            src={StashPro}
                            alt="Stash Pro"
                            unoptimized
                            className="h-4 w-auto max-w-full @lg:h-6"
                        />
                    </h2>

                    <p className="mt-4 max-w-md font-figtree text-lg leading-snug font-bold tracking-tight text-pretty @lg:mt-8 @4xl:text-2xl">
                        {offer ? (
                            <>
                                Don&apos;t get lost in API keys and configs.{" "}
                                <br />
                                Let Pro handle the heavy lifting.
                            </>
                        ) : (
                            "Manage your subscription and the services connected to this instance."
                        )}
                    </p>
                </div>

                {/* Floating aside */}

                <div className="min-w-0 self-center rounded-xl border border-kumo-line bg-card p-5 text-card-foreground shadow-lg">
                    {offer ? (
                        <Pricing />
                    ) : (
                        <ProStatusSummary
                            status={status}
                            error={
                                (action === "check" && task.error) ||
                                query.error
                            }
                            checking={action === "check" && task.busy}
                            busy={task.busy}
                            check={check}
                        />
                    )}

                    {/* Keep the form mounted when the offer gives way to a pending or failed result */}
                    {status.state !== "active" && (
                        <ProActivation
                            configured={status.instanceId !== null}
                            busy={task.busy}
                            activate={activate}
                            trigger={
                                <Button
                                    variant="secondary"
                                    size="lg"
                                    className="mt-4 w-full justify-center"
                                    icon={<IconKey aria-hidden="true" />}
                                >
                                    Enter product key
                                </Button>
                            }
                        />
                    )}
                </div>
            </section>

            {message && (
                <p className="text-center text-base font-medium text-kumo-subtle">
                    {message}
                </p>
            )}

            <WhatsIncluded />
        </div>
    );
};
