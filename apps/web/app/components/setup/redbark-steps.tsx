"use client";

import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { ConfettiButton } from "@repo/design-system/components/magic/confetti";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowRight, IconBook, IconConfetti } from "@tabler/icons-react";
import { m } from "framer-motion";
import Image, { type StaticImageData } from "next/image";
import { useMemo, useState } from "react";
import ReactDOM from "react-dom";

import { LazyPresence } from "@/app/components/lazy-presence";

import WalkthroughImage1 from "@/app/assets/img/setup/redbark-walkthrough/step1.png";
import WalkthroughImage2 from "@/app/assets/img/setup/redbark-walkthrough/step2.gif";
import WalkthroughImage3 from "@/app/assets/img/setup/redbark-walkthrough/step3.gif";
import WalkthroughImage4 from "@/app/assets/img/setup/redbark-walkthrough/step4.png";
import Link from "@/lib/link";

const STEP_CONTENT = [
    {
        image: WalkthroughImage1,
        title: "Create your Redbark account",
        description: (
            <>
                <p>
                    To get started, you'll need to{" "}
                    <Link
                        href="https://app.redbark.com/sign-up"
                        className="font-medium"
                    >
                        create a Redbark account
                    </Link>
                    . All plans include a 7-day free trial with no credit card
                    required.
                </p>
            </>
        ),
    },
    {
        image: WalkthroughImage2,
        title: "Add an API integration",
        description: (
            <>
                <p>
                    After verifying your email address, you should be taken to
                    the onboarding wizard. Choose the{" "}
                    <span className="font-medium">"API"</span> option shown at
                    the bottom of the list.
                </p>

                <p>
                    If you've previously completed the onboarding wizard, or
                    already have a Redbark account, you can skip this step.
                </p>
            </>
        ),
    },
    {
        image: WalkthroughImage3,
        title: "Generate an API key",
        description: (
            <>
                <p>
                    Click the{" "}
                    <span className="font-medium">"Generate API Key"</span>{" "}
                    button to create a new API key. Copy the key to your
                    clipboard and paste it into Stash.
                </p>

                <p>
                    If you've previously completed the onboarding wizard, you
                    can generate an API key from the{" "}
                    <Link
                        href="https://app.redbark.com/settings/api-mcp"
                        className="font-medium text-nowrap"
                    >
                        API & MCP settings
                    </Link>{" "}
                    page in your Redbark account.
                </p>
            </>
        ),
        imageClass: "object-bottom",
    },
    {
        image: WalkthroughImage4,
        title: "Connect your accounts",
        description: (
            <>
                <p>
                    Follow the instructions to connect your bank accounts to
                    Redbark. This will allow Stash to read your account and
                    transaction data.
                </p>
                <p>
                    This doesn't need to be done right away as Stash syncs
                    accounts from Redbark as they're added, but it's a good idea
                    to do it sooner rather than later as most Stash features
                    require at least one account to be connected.
                </p>
            </>
        ),
    },
];

export const RedBarkSteps = ({
    trigger,
    ...props
}: { trigger?: React.ReactNode } & Omit<
    React.ComponentProps<typeof DialogTrigger>,
    "children"
>) => {
    const [currentStep, setCurrentStep] = useState(1);

    const totalSteps = STEP_CONTENT.length;
    const handleContinue = () =>
        currentStep < totalSteps && setCurrentStep(currentStep + 1);
    const handleBack = () => currentStep > 1 && setCurrentStep(currentStep - 1);

    const step = useMemo(() => {
        return {
            image: STEP_CONTENT[currentStep - 1]?.image,
            title: STEP_CONTENT[currentStep - 1]?.title,
            description: STEP_CONTENT[currentStep - 1]?.description,
            imageClass: STEP_CONTENT[currentStep - 1]?.imageClass,
        };
    }, [currentStep, STEP_CONTENT]);

    ReactDOM.preload(WalkthroughImage1.src, { as: "image" });
    ReactDOM.preload(WalkthroughImage2.src, { as: "image" });
    ReactDOM.preload(WalkthroughImage3.src, { as: "image" });

    return (
        <Dialog
            onOpenChange={(open) => {
                if (open) setCurrentStep(1);
            }}
        >
            <DialogTrigger className="w-auto" {...props}>
                {trigger ?? (
                    <Button
                        variant="tertiary"
                        className="w-full items-center justify-center px-4"
                    >
                        <IconBook stroke={2} className="size-4" />
                        See instructions
                    </Button>
                )}
            </DialogTrigger>

            <DialogContent className="gap-0 p-0 [&>button:last-child]:text-white">
                <div className="space-y-6 overflow-hidden">
                    <LazyPresence initial={false} mode="wait">
                        <StepContent
                            key={step.image?.src}
                            step={currentStep}
                            {...step}
                        />
                    </LazyPresence>

                    <div className="flex flex-col justify-between gap-4 px-6 pt-3 pb-6 sm:flex-row sm:items-center">
                        <div className="flex justify-center space-x-1.5 max-sm:order-1">
                            {[...Array(totalSteps)].map((_, index) => (
                                <div
                                    className={cn(
                                        "size-1.5 rounded-full bg-primary",
                                        index + 1 === currentStep
                                            ? "bg-primary"
                                            : "opacity-20",
                                    )}
                                    key={String(index)}
                                />
                            ))}
                        </div>

                        <DialogFooter>
                            <Button
                                onClick={handleBack}
                                variant="secondary"
                                className="group h-auto px-4.5 py-2 text-base!"
                                disabled={currentStep === 1}
                            >
                                Previous
                            </Button>
                            {currentStep < totalSteps ? (
                                <Button
                                    className="group h-auto px-4.5 py-2 text-base!"
                                    onClick={handleContinue}
                                    variant="primary"
                                >
                                    Next
                                    <IconArrowRight
                                        stroke={2}
                                        aria-hidden="true"
                                        className="-me-1 size-4 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                                    />
                                </Button>
                            ) : (
                                <DialogClose>
                                    <ConfettiButton variant="tertiary">
                                        Done!{" "}
                                        <IconConfetti
                                            stroke={2}
                                            className="size-4"
                                        />
                                    </ConfettiButton>
                                </DialogClose>
                            )}
                        </DialogFooter>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
};

const StepContent = ({
    step,
    title,
    image,
    imageClass,
    description,
}: {
    step: number;
    title: string;
    image: StaticImageData;
    imageClass?: string;
    description: React.ReactNode;
}) => {
    return (
        <m.div
            key={step}
            initial={{
                opacity: 0,
                scale: 0.97,
                filter: "blur(2px)",
            }}
            animate={{
                opacity: 1,
                scale: 1,
                filter: "blur(0px)",
            }}
            exit={{
                opacity: 0,
                scale: 0.97,
                filter: "blur(2px)",
            }}
            transition={{
                duration: 0.2,
                ease: "easeInOut",
            }}
        >
            <DialogHeader className="p-1">
                <div className="h-64 w-full overflow-hidden rounded-lg border border-kumo-line/90 shadow-sm shadow-slate-400/20">
                    <Image
                        alt={title}
                        src={image}
                        className={cn(
                            "h-64 w-full translate-z-0 object-cover backface-hidden",
                            imageClass,
                        )}
                        unoptimized
                        preload
                    />
                </div>

                <div className="px-6 py-6">
                    <DialogTitle
                        className={cn(
                            "flex flex-col items-center gap-2 text-xl font-semibold",
                            font.figtree.className,
                        )}
                    >
                        <span className="mt-px flex h-5.5 items-center justify-center rounded-full border border-primary/40 bg-primary/10 px-2 text-center text-sm leading-none font-bold text-primary">
                            <span className="relative -mt-px">Step {step}</span>
                        </span>

                        <span>{title}</span>
                    </DialogTitle>

                    <DialogDescription className="mt-4 w-full space-y-2 text-center text-[14px] leading-[1.186rem] text-pretty will-change-transform">
                        {description}
                    </DialogDescription>
                </div>
            </DialogHeader>
        </m.div>
    );
};
