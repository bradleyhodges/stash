"use client";

import type { ComponentType, JSX } from "react";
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
import { RestoreProStep, RestoreUploadStep } from "./restore-step";
import { SETUP_STEPS, type SetupStepId } from "./step-config";
import { StepTransition } from "./step-transition";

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
    "restore-upload": RestoreUploadStep,
    "restore-stash-pro": RestoreProStep,
} satisfies Record<SetupStepId, ComponentType>;

/**
 * Selects the step for the stored setup position and passes the navigation direction into
 * its transition.
 */
export const SetupSteps = (): JSX.Element => {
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
