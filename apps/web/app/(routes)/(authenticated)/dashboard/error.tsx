"use client";

import { PortalRouteError } from "@/app/components/errors/portal-route-error";

interface ErrorProps {
    error: Error & { digest?: string };
    reset?: () => void;
    unstable_retry?: () => void;
}

export default function DashboardRouteError(props: ErrorProps) {
    return <PortalRouteError routeLabel="the dashboard" {...props} />;
}
