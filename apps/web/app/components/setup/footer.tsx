"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowRight } from "@tabler/icons-react";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { type UseFormTrigger, useFormContext } from "react-hook-form";
import { SETUP_STEPS } from "@/app/components/setup/step-config";
import type { FormSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";
import { SetupStepper } from "./stepper";

export const SetupFooter = () => {
    const { currentStep, hideFooter } = useSetupStore();
    const {
        trigger,
        formState: { isSubmitting, isLoading },
    } = useFormContext<FormSchema>();

    return (
        <AnimatePresence initial={false}>
            {!hideFooter && (
                <motion.div
                    initial={{
                        opacity: 0,
                        y: 61,
                        scale: 0.95,
                        borderTopColor: "transparent",
                        height: 0,
                    }}
                    animate={{
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        borderTopColor: "var(--color-kumo-line)",
                        height: "85px",
                    }}
                    exit={{
                        opacity: 0,
                        y: 61,
                        scale: 0.95,
                        borderTopColor: "transparent",
                        height: 0,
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
                    className="flex h-21.25! w-full shrink-0 origin-center flex-row items-center justify-between gap-3 border-kumo-line border-t p-6"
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
                </motion.div>
            )}
        </AnimatePresence>
    );
};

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
}) => {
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

    return (
        <Button
            variant="primary"
            onClick={() => {
                if (nextButtonDisabled) return;

                // Clear the previous step value
                if (previousStep) setPreviousStep(null);

                // Trigger the form validation for the current step fields
                trigger(currentStepFields, { shouldFocus: true }).then(
                    (isValid) => {
                        if (!isValid) {
                            recordValidationAttempt();
                            return;
                        }

                        setCurrentStep(currentStep + 1);
                        setTransitionDirection("forward");
                    },
                );
            }}
            disabled={isSubmitting || isLoading || nextButtonDisabled}
            className={cn("group", className)}
        >
            Continue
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
}) => {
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
    const [disabled, setDisabled] = useState(isSubmitting || isLoading);

    useEffect(() => {
        setDisabled(currentStep === 1);
    }, [currentStep]);

    return (
        <Button
            variant="secondary"
            onClick={() => {
                setCurrentStep(previousStep ?? currentStep - 1);
                setTransitionDirection("back");

                // Clear the previous step value
                if (previousStep) setPreviousStep(null);

                // Hide the footer and stepper when moving back to the initial step
                if (currentStep === 2) {
                    setHideFooter(true);
                    setHideStepper(true);
                }

                // If the next button is disabled, enable it
                if (nextButtonDisabled) {
                    setNextButtonDisabled(false);
                }
            }}
            disabled={disabled}
            className={className}
        >
            Go back
        </Button>
    );
};
