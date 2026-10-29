"use client";
import Link from "next/link";

import { useSetup } from "@/app/components/setup/context";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";

export function FinishStep() {
    const { message, signedIn, outcome } = useSetup();
    const target = !signedIn
        ? "/auth"
        : outcome === "needs_attention" || outcome === "unknown"
          ? "/settings/application#pro"
          : "/dashboard";

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            <div className="flex flex-col px-4 pt-3 pb-6">
                <SetupHeading>Let's smoke the tires on this puppy</SetupHeading>
                <SetupSubHeading>{message}</SetupSubHeading>
            </div>
            <Link href={target} className="text-sm text-primary underline">
                {signedIn
                    ? outcome === "needs_attention" || outcome === "unknown"
                        ? "Review Stash Pro settings"
                        : "Open Stash"
                    : "Sign in to Stash"}
            </Link>
        </div>
    );
}
