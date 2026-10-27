"use client";

import { Spinner } from "@repo/design-system/components/spinner";
import { useEffect, useState } from "react";
import { useSetupStore } from "@/app/state/setup";

export const DatabaseStep = () => {
    const { hideFooter, setHideFooter, currentStep, setCurrentStep } =
        useSetupStore();
    const [pgConnected, setPgConnected] = useState(false);
    const [pgHealthy, setPgHealthy] = useState(false);
    const [status, setStatus] = useState<
        | "connecting"
        | "checking"
        | "healthy"
        | "unhealthy"
        | "unreachable"
        | "maintenance"
    >("connecting");

    // TODO: Just a dummy timer to simulate the database connection check. Replace with actual database connection check.
    useEffect(() => {
        setHideFooter(true);

        const timer = setTimeout(() => {
            setStatus("checking");
            const timer2 = setTimeout(() => {
                setPgHealthy(true);
                setPgConnected(true);
                setStatus("healthy");

                setHideFooter(true);
                setCurrentStep(currentStep + 1);
            }, 1000);
            return () => clearTimeout(timer2);
        }, 300);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div className="flex flex-col gap-4 px-8 py-6 pb-10">
            {["connecting", "checking"].includes(status) && (
                <CheckingConnectionSpinner status={status} />
            )}
        </div>
    );
};

const CheckingConnectionSpinner = ({
    status,
}: {
    status:
        | "connecting"
        | "checking"
        | "healthy"
        | "unhealthy"
        | "unreachable"
        | "maintenance";
}) => {
    return (
        <div className="flex h-64 w-full flex-col items-center justify-center gap-3 rounded-xl border border-kumo-line/40 bg-accent/50">
            <Spinner className="size-6 text-primary" />
            <p className="font-medium text-slate-950 text-sm">
                {status === "connecting"
                    ? "Getting ready..."
                    : "Checking database connection..."}
            </p>
        </div>
    );
};
