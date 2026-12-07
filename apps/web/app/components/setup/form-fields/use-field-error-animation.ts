"use client";

import type { RefObject } from "react";
import { useCallback, useEffect, useRef } from "react";
import { type Control, useFormState } from "react-hook-form";
import type { FormSchema } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";

const ERROR_ANIMATION_DURATION = 1000;

type FieldErrorAnimation<Element extends HTMLElement> = {
    errorAnimationRef: RefObject<Element | null>;
    restartErrorAnimation: () => void;
    stopErrorAnimation: () => void;
};

/**
 * Restarts the error animation when a new submit or next-step validation leaves the field
 * invalid.
 *
 * @param control - The form controller that supplies the submission count.
 * @param invalid - Whether the field currently fails validation.
 *
 * @returns The animated element ref and manual lifecycle controls.
 */
export const useFieldErrorAnimation = <Element extends HTMLElement>(
    control: Control<FormSchema>,
    invalid: boolean,
): FieldErrorAnimation<Element> => {
    const elementRef = useRef<Element | null>(null);
    const timeoutRef = useRef<number | null>(null);
    const { submitCount } = useFormState({ control });
    const validationAttempt = useSetupStore((state) => state.validationAttempt);
    const previousSubmitCountRef = useRef(submitCount);
    const previousValidationAttemptRef = useRef(validationAttempt);

    /** Clears the animation and any pending timer from the previous attempt. */
    const stopErrorAnimation = useCallback((): void => {
        if (timeoutRef.current !== null) {
            window.clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }

        elementRef.current?.classList.remove("animate__headShake");
    }, []);

    /** Restarts the CSS animation for the currently mounted field. */
    const restartErrorAnimation = useCallback((): void => {
        const element = elementRef.current;

        if (!element) return;

        if (timeoutRef.current !== null)
            window.clearTimeout(timeoutRef.current);

        // Force layout after removing the class so restoring it starts a new animation
        element.classList.remove("animate__headShake");
        void element.offsetWidth;
        element.classList.add("animate__headShake");

        timeoutRef.current = window.setTimeout(() => {
            element.classList.remove("animate__headShake");
            timeoutRef.current = null;
        }, ERROR_ANIMATION_DURATION);
    }, []);

    // Compare attempt counters so unrelated rerenders leave the animation alone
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

        if (submitted || validationAttempted) restartErrorAnimation();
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
