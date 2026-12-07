"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { LayerCard } from "@repo/design-system/components/kumo/components/layer-card";
import { captureSentryException } from "@repo/observability/error";
import { IconAlertCircle, IconRotate } from "@tabler/icons-react";
import type { ErrorInfo } from "react";
import {
    ErrorBoundary as ErrorBoundaryComponent,
    type FallbackProps,
} from "react-error-boundary";

const shouldShowErrorDetails = process.env.NODE_ENV !== "production";

function logError(error: unknown, info: ErrorInfo) {
    captureSentryException(error, {
        tags: {
            boundary: "portal.react",
        },
        contexts: {
            react: {
                component_stack: info.componentStack,
            },
        },
    });
}

export const ErrorBoundary = ({ children }: { children: React.ReactNode }) => (
    <ErrorBoundaryComponent
        FallbackComponent={ErrorFallback}
        onError={logError}
    >
        {children}
    </ErrorBoundaryComponent>
);

const ErrorFallback = ({ error, resetErrorBoundary }: FallbackProps) => {
    const errorMessage =
        error instanceof Error && error.message
            ? error.message
            : "No additional error details are available.";

    return (
        <div className="flex min-h-80 items-center justify-center px-4 py-10 sm:px-6">
            <LayerCard
                className="w-full max-w-md"
                role="alert"
                aria-live="assertive"
            >
                <div className="bg-kumo-danger-tint/25 text-kumo-danger mb-4 flex size-10 items-center justify-center rounded-lg">
                    <IconAlertCircle className="size-5" aria-hidden="true" />
                </div>
                <p className="text-kumo-danger text-sm font-medium">
                    Something went wrong
                </p>
                <h1 className="text-kumo-default mt-2 text-2xl leading-tight font-semibold">
                    This part of the portal could not load.
                </h1>
                <p className="text-kumo-subtle mt-3 text-sm leading-6">
                    We have captured the error. Please try again, and contact us
                    if it keeps happening.
                </p>
                {shouldShowErrorDetails ? (
                    <p className="bg-kumo-fill text-kumo-subtle mt-4 rounded-md px-3 py-2 text-xs leading-5">
                        {errorMessage}
                    </p>
                ) : null}
                <Button
                    className="mt-5"
                    icon={<IconRotate className="size-4" aria-hidden="true" />}
                    onClick={resetErrorBoundary}
                    variant="primary"
                >
                    Try again
                </Button>
            </LayerCard>
        </div>
    );
};
