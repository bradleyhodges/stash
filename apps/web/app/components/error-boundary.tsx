"use client";

import { Button } from "@repo/design-system/components/button";
import { LayerCard } from "@repo/design-system/components/layer-card";
import { captureSentryException } from "@repo/observability/error";
import { IconAlertCircle, IconRotate } from "@tabler/icons-react";
import type { ErrorInfo, JSX } from "react";
import {
    ErrorBoundary as ErrorBoundaryComponent,
    type FallbackProps,
} from "react-error-boundary";

const shouldShowErrorDetails = process.env.NODE_ENV !== "production";

export const ErrorBoundary = ({
    children,
}: {
    children: React.ReactNode;
}): JSX.Element => (
    <ErrorBoundaryComponent
        FallbackComponent={ErrorFallback}
        onError={logError}
    >
        {children}
    </ErrorBoundaryComponent>
);

/**
 * Reports a render failure with its React component stack so Sentry can group portal errors.
 *
 * @param error - The error thrown while rendering.
 * @param info - React's component stack for the failure.
 */
const logError = (error: unknown, info: ErrorInfo): void => {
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
};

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
                <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-kumo-danger-tint/25 text-kumo-danger">
                    <IconAlertCircle className="size-5" aria-hidden="true" />
                </div>

                <p className="text-sm font-medium text-kumo-danger">
                    Something went wrong
                </p>

                <h1 className="mt-2 text-2xl leading-tight font-semibold text-kumo-default">
                    This part of the portal could not load.
                </h1>

                <p className="mt-3 text-sm leading-6 text-kumo-subtle">
                    We have captured the error. Please try again, and contact us
                    if it keeps happening.
                </p>

                {shouldShowErrorDetails ? (
                    <p className="mt-4 rounded-md bg-kumo-fill px-3 py-2 text-xs leading-5 text-kumo-subtle">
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
