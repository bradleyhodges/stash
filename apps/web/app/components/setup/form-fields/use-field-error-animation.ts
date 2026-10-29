"use client";

import { useCallback, useEffect, useRef } from "react";
import { type Control, useFormState } from "react-hook-form";

import type { FormSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";

const ERROR_ANIMATION_DURATION = 1000;

export const useFieldErrorAnimation = <Element extends HTMLElement>(
    control: Control<FormSchema>,
    invalid: boolean,
) => {
    const elementRef = useRef<Element | null>(null);
    const timeoutRef = useRef<number | null>(null);
    const { submitCount } = useFormState({ control });
    const validationAttempt = useSetupStore((state) => state.validationAttempt);
    const previousSubmitCountRef = useRef(submitCount);
    const previousValidationAttemptRef = useRef(validationAttempt);

    const stopErrorAnimation = useCallback(() => {
        if (timeoutRef.current !== null) {
            window.clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }

        elementRef.current?.classList.remove("animate__headShake");
    }, []);

    const restartErrorAnimation = useCallback(() => {
        const element = elementRef.current;

        if (!element) {
            return;
        }

        if (timeoutRef.current !== null) {
            window.clearTimeout(timeoutRef.current);
        }

        element.classList.remove("animate__headShake");
        void element.offsetWidth;
        element.classList.add("animate__headShake");

        timeoutRef.current = window.setTimeout(() => {
            element.classList.remove("animate__headShake");
            timeoutRef.current = null;
        }, ERROR_ANIMATION_DURATION);
    }, []);

    useEffect(() => {
        const submitted = submitCount !== previousSubmitCountRef.current;
        const validationAttempted =
            validationAttempt !== previousValidationAttemptRef.current;

        previousSubmitCountRef.current = submitCount;
        previousValidationAttemptRef.current = validationAttempt;

        if (!invalid) {
            stopErrorAnimation();

            return;
        }

        if (submitted || validationAttempted) {
            restartErrorAnimation();
        }
    }, [
        invalid,
        restartErrorAnimation,
        stopErrorAnimation,
        submitCount,
        validationAttempt,
    ]);

    useEffect(
        () => () => {
            stopErrorAnimation();
        },
        [stopErrorAnimation],
    );

    return {
        errorAnimationRef: elementRef,
        restartErrorAnimation,
        stopErrorAnimation,
    };
};
