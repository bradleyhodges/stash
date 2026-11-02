"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";

import {
    type OpenSetupStatus,
    readSetupStatus,
    setupMessage,
} from "@/lib/setup/client";

/** Both entry pages use authoritative status; a failed read never opens setup. */
export function SetupAccessGate({
    mode,
    children,
}: {
    mode: "setup" | "auth";
    children: ReactNode | ((status: OpenSetupStatus) => ReactNode);
}) {
    const router = useRouter();
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<{
        status?: Awaited<ReturnType<typeof readSetupStatus>>;
        error?: string;
    }>({});
    useEffect(() => {
        const controller = new AbortController();
        setState({});
        void readSetupStatus(controller.signal)
            .then((status) => {
                if (controller.signal.aborted) return;
                setState({ status });
                if (mode === "setup" && status.configured)
                    router.replace("/auth");
                if (mode === "auth" && !status.configured)
                    router.replace("/setup");
            })
            .catch((cause) => {
                if (!controller.signal.aborted)
                    setState({ error: setupMessage(cause) });
            });

        return () => controller.abort();
    }, [attempt, mode, router]);
    if (state.error)
        return (
            <div className="flex flex-col gap-4 px-8 py-6" role="alert">
                <p className="text-sm">{state.error}</p>
                <Button
                    variant="secondary"
                    onClick={() => setAttempt((value) => value + 1)}
                >
                    Try again
                </Button>
            </div>
        );
    const status = state.status;
    if (!status || (mode === "setup" ? status.configured : !status.configured))
        return (
            <p
                role="status"
                className="flex items-center justify-center gap-2 px-8 py-6 text-sm"
            >
                <Spinner className="size-4" />
                Checking setup status…
            </p>
        );

    return typeof children === "function" && !status.configured
        ? children(status)
        : typeof children === "function"
          ? null
          : children;
}
