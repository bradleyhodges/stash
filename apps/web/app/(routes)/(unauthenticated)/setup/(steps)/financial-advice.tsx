"use client";

import { ScrollArea } from "@repo/design-system/components/scroll-area";
import Image from "next/image";
import { type ReactElement, useCallback, useEffect } from "react";
import { useFormContext } from "react-hook-form";
import setupIllustration from "@/app/assets/img/reallybruh.png";
import { CheckboxField } from "@/app/components/setup/form-fields/checkbox";
import { SetupHeading, SetupSubHeading } from "@/app/components/setup/heading";
import { TermsContent } from "@/app/components/setup/terms-content";
import type { FormSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";
import Link from "@/lib/link";

/** Presents the terms and unlocks acceptance when their final marker is visible. */
export const FinancialAdviceStep = (): ReactElement => {
    const {
        control,
        clearErrors,
        setError,
        formState: { errors },
    } = useFormContext<FormSchema>();
    const {
        validationAttempt,
        setHasReadFinancialAdvice,
        hasReadFinancialAdvice,
    } = useSetupStore();
    const adviceErrorType = errors.acceptFinancialAdvice?.type;

    /** Unlock acceptance when the end is visible, including when the terms fit without scrolling. */
    const observeEndOfTerms = useCallback(
        (marker: HTMLDivElement | null) => {
            if (!marker || hasReadFinancialAdvice) return;

            const observer = new IntersectionObserver(
                ([entry]) => {
                    if (!entry?.isIntersecting || entry.intersectionRatio < 1)
                        return;

                    setHasReadFinancialAdvice(true);
                    observer.disconnect();
                },
                { threshold: 1 },
            );

            observer.observe(marker);
            return () => observer.disconnect();
        },
        [hasReadFinancialAdvice, setHasReadFinancialAdvice],
    );

    useEffect(() => {
        if (!validationAttempt) return;

        if (!hasReadFinancialAdvice && adviceErrorType !== "unread")
            setError("acceptFinancialAdvice", {
                type: "unread",
                message: "Read all terms before accepting",
            });
        else if (hasReadFinancialAdvice && adviceErrorType === "unread")
            clearErrors("acceptFinancialAdvice");
    }, [
        adviceErrorType,
        clearErrors,
        hasReadFinancialAdvice,
        setError,
        validationAttempt,
    ]);

    return (
        <div className="p-1">
            <div className="relative h-40 w-full overflow-hidden rounded-xl">
                <Image
                    src={setupIllustration}
                    alt=""
                    className="h-auto max-h-40 w-full scale-110 object-cover"
                    aria-hidden={true}
                />

                <p
                    className="absolute right-0 bottom-0 left-0 z-10 w-full py-3 text-center text-sm font-semibold text-white text-shadow-lg text-shadow-slate-950/10"
                    aria-hidden={true}
                >
                    Yep, in a damn open source project.. sigh..
                </p>
            </div>

            <div className="flex flex-col gap-4 px-8 py-6">
                <div className="flex flex-col px-4 pt-3 pb-2">
                    <SetupHeading>First, housekeeping...</SetupHeading>

                    <SetupSubHeading
                        as="div"
                        className="mt-3 flex flex-col gap-3"
                    >
                        <p>
                            Before we get started, Australian law requires that
                            we make it really clear to you that Stash is{" "}
                            <strong className="font-semibold">
                                <span className="underline">not</span>{" "}
                                <Link href="https://www.asic.gov.au/regulatory-resources/financial-services/giving-financial-product-advice">
                                    a financial advice product
                                </Link>{" "}
                            </strong>
                            and is not intended to replace professional advice.
                            It's a tool for you to help you understand your
                            finances and encourage smarter saving practices.
                        </p>

                        <p>
                            You'll need to read and accept the terms of use
                            below to continue.
                        </p>
                    </SetupSubHeading>
                </div>

                <div className="relative rounded-xl border border-kumo-line bg-accent/20">
                    <ScrollArea className="h-64">
                        <TermsContent />

                        <div
                            ref={observeEndOfTerms}
                            aria-hidden="true"
                            className="h-px"
                        />
                    </ScrollArea>
                </div>

                <div className="px-2 sm:items-center">
                    <CheckboxField
                        name="acceptFinancialAdvice"
                        label={`I have read and accepted the terms of use${!hasReadFinancialAdvice ? " (read all terms before accepting)" : ""}`}
                        control={control}
                        clearErrors={clearErrors}
                        disabled={!hasReadFinancialAdvice}
                    />
                </div>
            </div>
        </div>
    );
};
