"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import Link from "next/link";

import { useSetup } from "@/app/components/setup/context";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";

export function ProgressStep() {
    const { phase, message, checkStatus } = useSetup();

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>Setup in progress</SetupHeading>
                <SetupSubHeading>
                    Keep this page open while Stash creates your account and
                    saves your settings.
                </SetupSubHeading>
            </div>
            {phase === "uncertain" ? (
                <>
                    <p role="alert" className="text-sm">
                        {message}
                    </p>
                    <Button variant="primary" onClick={checkStatus}>
                        Check setup status
                    </Button>
                    <Link
                        href="/auth"
                        className="text-sm text-primary underline"
                    >
                        Go to sign in
                    </Link>
                </>
            ) : (
                <div
                    role="status"
                    className="flex h-64 w-full flex-col items-center justify-center gap-3 rounded-xl border border-kumo-line/40 bg-accent/50"
                >
                    <Spinner className="size-6 text-primary" />
                    <p className="text-sm font-medium text-slate-950">
                        {phase === "signing-in"
                            ? "Signing you in…"
                            : phase === "checking"
                              ? "Checking whether setup completed…"
                              : "Creating your account and saving settings…"}
                    </p>
                </div>
            )}
        </div>
    );
}
