"use client";

import type { JSX, ReactNode } from "react";
import { FireForm } from "./form";
import { FireResults } from "./results";
import { useFireScenario } from "./use-scenario";

export const FireScenario = ({
    heading,
    notice,
    footer,
}: {
    heading: ReactNode;
    notice: ReactNode;
    footer: ReactNode;
}): JSX.Element => {
    const state = useFireScenario();

    return (
        <div className="space-y-8">
            <FireForm state={state} heading={heading} notice={notice} />

            <FireResults state={state} footer={footer} />
        </div>
    );
};
