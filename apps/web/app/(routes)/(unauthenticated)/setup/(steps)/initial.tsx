"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowRight, IconChevronRight } from "@tabler/icons-react";

import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import {
    SETUP_STEPS,
    type SetupStepId,
} from "@/app/components/setup/step-config";
import { useSetupStore } from "@/app/state/setup";

const RESTORE_OPTIONS = [
    {
        id: "upload-backup",
        title: "Upload backup",
        description: "Upload and restore a Stash backup to this system",
        nextStep: "restore-upload",
    },
    {
        id: "stash-pro",
        title: "Stash Pro",
        description: "Restore from your Stash Pro backup",
        nextStep: "restore-stash-pro",
    },
] satisfies {
    id: string;
    title: string;
    description: string;
    nextStep: SetupStepId;
}[];

export const InitialStep = () => {
    const {
        currentStep,
        setCurrentStep,
        setTransitionDirection,
        setHideFooter,
        setHideStepper,
    } = useSetupStore();

    return (
        <div className="flex flex-col">
            <div className="flex flex-col px-12 py-10">
                <SetupHeading className="flex flex-row items-center gap-2 text-[26px] font-semibold">
                    Welcome!
                </SetupHeading>

                <SetupSubHeading className="mt-2">
                    Are you ready to reclaim control of your finances, explore
                    your spending habits, and make smarter financial decisions?
                </SetupSubHeading>

                <Button
                    variant="primary"
                    onClick={() => {
                        setTransitionDirection("forward");
                        setCurrentStep(currentStep + 1);
                        setHideFooter(false);
                        setHideStepper(false);
                    }}
                    className="group mt-6 h-11 w-full items-center justify-center gap-0 rounded-full"
                >
                    Set up your Stash instance
                    <div className="flex size-4 items-center justify-center opacity-0 transition-[opacity,translate] duration-150 -translate-x-1 group-hover:translate-x-0 group-hover:opacity-100">
                        <IconArrowRight stroke={3} className="size-4" />
                    </div>
                </Button>
            </div>

            <div className="flex flex-col">
                <div className="relative flex flex-row items-center justify-center gap-2 before:absolute before:top-1/2 before:left-0 before:z-0 before:h-full before:h-px before:w-full before:bg-gray-200 before:content-['']">
                    <span className="relative z-5 bg-white px-2 text-sm font-medium">
                        or restore
                    </span>
                </div>

                <div className="flex flex-col p-2">
                    {RESTORE_OPTIONS.map((option) => (
                        <Button
                            key={option.id}
                            variant="ghost"
                            onClick={() => {
                                setCurrentStep(
                                    SETUP_STEPS.find(
                                        (step) => step.id === option.nextStep,
                                    )?.position ?? 0,
                                );
                                setTransitionDirection("forward");
                            }}
                            className="group h-auto w-full flex-row justify-between px-8 py-4"
                            aria-label={option.description}
                        >
                            <div className="flex flex-col items-start text-left">
                                <p
                                    className={cn(
                                        "text-base font-medium",
                                        font.figtree.className,
                                    )}
                                >
                                    {option.title}
                                </p>

                                <p className="text-sm font-normal text-gray-500">
                                    {option.description}
                                </p>
                            </div>

                            <IconChevronRight
                                stroke={2}
                                className="size-4 opacity-60 transition-opacity duration-150 group-hover:opacity-100"
                            />
                        </Button>
                    ))}
                </div>
            </div>
        </div>
    );
};
