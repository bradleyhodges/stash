"use client";

import {
    Stepper,
    StepperIndicator,
    StepperItem,
} from "@repo/design-system/components/stepper";
import { cn } from "@repo/design-system/lib/utils";
import { m } from "motion/react";
import type { JSX } from "react";
import { LazyPresence } from "@/app/components/lazy-presence";
import { SETUP_STEPS } from "@/app/components/setup/step-config";
import { useSetupStore } from "@/app/state/setup";

const MotionStepper = m.create(Stepper);

const VISIBLE_SETUP_STEPS = SETUP_STEPS.slice(1).filter(
    (step) => step.position <= 10,
);

export const SetupStepper = (): JSX.Element => {
    const { currentStep, hideStepper } = useSetupStore();
    const displayedStep =
        currentStep === 97 || currentStep === 98 ? 6 : currentStep;

    return (
        <LazyPresence initial={false}>
            {!hideStepper && (
                <MotionStepper
                    initial={{
                        opacity: 0,
                    }}
                    animate={{
                        opacity: 1,
                        transition: {
                            delay: 0.4,
                        },
                    }}
                    exit={{ opacity: 0 }}
                    transition={{
                        duration: 0.2,
                    }}
                    className="w-fit! grow-0 gap-1.25"
                    value={displayedStep}
                >
                    {VISIBLE_SETUP_STEPS.map((step) => {
                        const isCurrentStep = step.position === displayedStep;
                        const isCompletedStep = step.position < displayedStep;

                        return (
                            <StepperItem
                                className={cn(
                                    isCurrentStep
                                        ? "w-6"
                                        : isCompletedStep
                                          ? "w-1.25"
                                          : "w-1.75",
                                    isCompletedStep
                                        ? "bg-primary ring-primary"
                                        : isCurrentStep
                                          ? "bg-white ring-primary"
                                          : "bg-gray-300 ring-gray-300",
                                    "shrink-0 grow-0 overflow-hidden rounded-full ring-2 transition-[width,background-color] duration-200 ease-out",
                                )}
                                key={step.id}
                                step={step.position}
                            >
                                <StepperIndicator
                                    asChild
                                    className="h-1.25 w-[inherit] rounded-full bg-inherit!"
                                >
                                    <span className="sr-only">{step.id}</span>
                                </StepperIndicator>
                            </StepperItem>
                        );
                    })}
                </MotionStepper>
            )}
        </LazyPresence>
    );
};
