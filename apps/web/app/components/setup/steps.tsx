"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ComponentType } from "react";

import { DatabaseStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/database";
import { FinancialAdviceStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/financial-advice";
import { FinishStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/finish";
import { InitialStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/initial";
import { ProgressStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/progress";
import { RedBarkStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/redbark";
import { ServicesManualStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/services-manual";
import { ServicesModeStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/services-mode";
import { StashProStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/services-stashpro";
import { SettingsStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/settings";
import { UserStep } from "@/app/(routes)/(unauthenticated)/setup/(steps)/user";
import { useSetupStore } from "@/app/state/setup";

import { SetupHeading, SetupSubHeading } from "./heading";
import { SETUP_STEPS, type SetupStepId } from "./step-config";
import { StepTransition } from "./step-transition";

const RestoreUnavailableStep = () => (
    <div className="flex flex-col gap-4 px-8 py-6 pb-10">
        <div className="flex flex-col px-4 pt-3 pb-6">
            <SetupHeading>Restore a backup</SetupHeading>
            <SetupSubHeading>
                Backup restoration is not available in this setup flow yet. Your
                instance has not been changed.
            </SetupSubHeading>
        </div>
        <Button
            variant="secondary"
            onClick={() =>
                useSetupStore.setState({
                    currentStep: 1,
                    transitionDirection: "back",
                    hideFooter: true,
                    hideStepper: true,
                })
            }
        >
            Go back
        </Button>
    </div>
);

const STEP_COMPONENTS = {
    initial: InitialStep,
    "financial-advice": FinancialAdviceStep,
    user: UserStep,
    settings: SettingsStep,
    redbark: RedBarkStep,
    "services-mode": ServicesModeStep,
    database: DatabaseStep,
    progress: ProgressStep,
    finish: FinishStep,
    "services-stash-pro": StashProStep,
    "services-manual": ServicesManualStep,
    "restore-upload": RestoreUnavailableStep,
    "restore-stash-pro": RestoreUnavailableStep,
} satisfies Record<SetupStepId, ComponentType>;

export const SetupSteps = () => {
    const currentStep = useSetupStore((state) => state.currentStep);
    const transitionDirection = useSetupStore(
        (state) => state.transitionDirection,
    );

    const step = SETUP_STEPS.find((entry) => entry.position === currentStep);
    const StepComponent = step ? STEP_COMPONENTS[step.id] : null;

    return (
        <StepTransition step={currentStep} direction={transitionDirection}>
            {StepComponent && <StepComponent />}
        </StepTransition>
    );
};
