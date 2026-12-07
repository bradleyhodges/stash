"use client";

import { Button } from "@repo/design-system/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowRight } from "@tabler/icons-react";
import { m } from "motion/react";
import type { JSX } from "react";
import { useRef } from "react";
import { type UseFormTrigger, useFormContext } from "react-hook-form";
import { LazyPresence } from "@/app/components/lazy-presence";
import {
    nextSetupPosition,
    previousSetupPosition,
    SETUP_STEPS,
} from "@/app/components/setup/step-config";
import type { FormSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";
import { SetupStepper } from "./stepper";

export const SetupFooter = (): JSX.Element => {
    const { currentStep, hideFooter } = useSetupStore();
    const {
        trigger,
        formState: { isSubmitting, isLoading },
    } = useFormContext<FormSchema>();

    return (
        <LazyPresence initial={false}>
            {!hideFooter && (
                <m.div
                    initial={{
                        opacity: 0,
                        y: 61,
                        scale: 0.95,
                        borderTopColor: "transparent",
                    }}
                    animate={{
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        borderTopColor: "var(--color-kumo-line)",
                    }}
                    exit={{
                        opacity: 0,
                        y: 61,
                        scale: 0.95,
                        borderTopColor: "transparent",
                    }}
                    transition={{
                        duration: 0.2,
                        delay: currentStep === 1 ? 0.5 : 0.2,
                        borderTopColor: {
                            delay: currentStep === 1 ? 0.7 : 0.2,
                        },
                    }}
                    style={{
                        borderTopStyle: "solid",
                        borderTopWidth: "1px",
                    }}
                    className="flex h-21.25! w-full shrink-0 origin-center flex-row items-center justify-between gap-3 border-t border-kumo-line p-6"
                >
                    <PreviousStepButton
                        className="self-start"
                        isSubmitting={isSubmitting}
                        isLoading={isLoading}
                    />

                    <SetupStepper />

                    <NextStepButton
                        className="self-end"
                        trigger={trigger}
                        isSubmitting={isSubmitting}
                        isLoading={isLoading}
                    />
                </m.div>
            )}
        </LazyPresence>
    );
};

/**
 * Validates the current step before advancing and prevents overlapping validation attempts.
 *
 * @param props - The button styling, validation trigger and current submission state.
 */
export const NextStepButton = ({
    className,
    trigger,
    isSubmitting,
    isLoading,
}: {
    className?: string;
    trigger: UseFormTrigger<FormSchema>;
    isSubmitting: boolean;
    isLoading: boolean;
}): JSX.Element => {
    const {
        currentStep,
        previousStep,
        nextButtonDisabled,
        recordValidationAttempt,
        setCurrentStep,
        setTransitionDirection,
        setPreviousStep,
    } = useSetupStore();

    const currentStepFields =
        SETUP_STEPS.find((step) => step.position === currentStep)?.fields ?? [];
    const validating = useRef(false);

    return (
        <Button
            variant="primary"
            type={currentStep === 7 ? "submit" : "button"}
            onClick={() => {
                if (
                    currentStep === 7 ||
                    nextButtonDisabled ||
                    validating.current
                )
                    return;
                validating.current = true;

                // Clear the previous step value
                if (previousStep) setPreviousStep(null);

                // Trigger the form validation for the current step fields
                trigger(currentStepFields, { shouldFocus: true })
                    .then((isValid) => {
                        if (!isValid) {
                            recordValidationAttempt();

                            return;
                        }

                        if (
                            useSetupStore.getState().currentStep !== currentStep
                        )
                            return;
                        setCurrentStep(nextSetupPosition(currentStep));
                        setTransitionDirection("forward");
                    })
                    .finally(() => {
                        validating.current = false;
                    });
            }}
            disabled={isSubmitting || isLoading || nextButtonDisabled}
            className={cn("group", className)}
        >
            {currentStep === 7 ? "Create instance" : "Continue"}

            <IconArrowRight
                stroke={2}
                className="size-4 opacity-60 transition-opacity duration-150 group-hover:opacity-100"
            />
        </Button>
    );
};

export const PreviousStepButton = ({
    className,
    isSubmitting,
    isLoading,
}: {
    className?: string;
    isSubmitting: boolean;
    isLoading: boolean;
}): JSX.Element => {
    const {
        currentStep,
        previousStep,
        nextButtonDisabled,
        setCurrentStep,
        setTransitionDirection,
        setHideFooter,
        setHideStepper,
        setNextButtonDisabled,
        setPreviousStep,
    } = useSetupStore();
    const { getValues } = useFormContext<FormSchema>();

    return (
        <Button
            variant="secondary"
            type="button"
            onClick={() => {
                setCurrentStep(
                    previousSetupPosition(
                        currentStep,
                        getValues("servicesMode"),
                    ),
                );
                setTransitionDirection("back");

                // Clear the previous step value
                if (previousStep) setPreviousStep(null);

                // Hide the footer and stepper when moving back to the initial step
                if (currentStep === 2) {
                    setHideFooter(true);
                    setHideStepper(true);
                }

                // If the next button is disabled, enable it
                if (nextButtonDisabled) setNextButtonDisabled(false);
            }}
            disabled={currentStep === 1 || isSubmitting || isLoading}
            className={className}
        >
            Go back
        </Button>
    );
};
