"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { LayerCard } from "@repo/design-system/components/kumo/components/layer-card";
import { captureSentryException } from "@repo/observability/error";
import {
    IconAlertTriangle,
    IconArrowLeft,
    IconRefresh,
} from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useState } from "react";

interface PortalRouteErrorProps {
    error: Error & { digest?: string };
    reset?: () => void;
    routeLabel: string;
    unstable_retry?: () => void;
}

export function PortalRouteError({
    error,
    reset,
    routeLabel,
    unstable_retry,
}: PortalRouteErrorProps) {
    const [eventId, setEventId] = useState<string | null>(null);
    const retry = unstable_retry ?? reset;
    const reference = eventId ?? error.digest;

    useEffect(() => {
        const capturedEventId = captureSentryException(error, {
            tags: {
                boundary: "portal.route",
                digest: error.digest,
                route: routeLabel,
            },
            contexts: {
                nextjs: {
                    digest: error.digest,
                },
            },
        });

        setEventId(capturedEventId);
    }, [error, routeLabel]);

    return (
        <div className="content flex min-h-[min(32rem,calc(100vh-8rem))] items-center justify-center px-6 py-10 lg:px-8">
            <LayerCard className="w-full max-w-2xl">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                    <div className="bg-kumo-danger/10 text-kumo-danger flex size-10 shrink-0 items-center justify-center rounded-lg">
                        <IconAlertTriangle
                            aria-hidden="true"
                            className="size-5"
                        />
                    </div>

                    <div className="min-w-0 flex-1">
                        <p className="text-kumo-danger text-sm font-medium">
                            Could not load {routeLabel}
                        </p>
                        <h1 className="text-kumo-default mt-2 text-2xl font-semibold text-balance">
                            This portal area could not load.
                        </h1>
                        <p className="text-kumo-subtle mt-3 max-w-xl text-sm leading-6">
                            We have captured the error for review. Try again
                            now; if it keeps failing, the reference below will
                            help support trace the issue.
                        </p>

                        {reference ? (
                            <dl className="border-kumo-line bg-kumo-tint mt-4 rounded-lg border px-3 py-2">
                                <dt className="text-kumo-subtle text-xs font-medium">
                                    Error reference
                                </dt>
                                <dd className="text-kumo-default mt-1 font-mono text-xs break-all">
                                    {reference}
                                </dd>
                            </dl>
                        ) : null}

                        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                            <Button
                                disabled={!retry}
                                icon={
                                    <IconRefresh
                                        aria-hidden="true"
                                        className="size-4"
                                    />
                                }
                                onClick={() => retry?.()}
                                variant="primary"
                            >
                                Try again
                            </Button>
                            <Link
                                className="text-kumo-default hover:bg-kumo-tint focus-visible:ring-kumo-brand inline-flex h-9 w-max items-center gap-1.5 rounded-lg px-3 text-sm font-medium outline-none focus-visible:ring-2"
                                href="/dashboard"
                            >
                                <IconArrowLeft
                                    aria-hidden="true"
                                    className="size-4"
                                />
                                Back to dashboard
                            </Link>
                        </div>
                    </div>
                </div>
            </LayerCard>
        </div>
    );
}
