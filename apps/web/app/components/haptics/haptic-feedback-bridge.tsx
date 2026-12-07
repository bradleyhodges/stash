"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useWebHaptics } from "web-haptics/react";
import {
    type HapticType,
    interactionHaptic,
    isPlainActivation,
    nearestSlider,
    SLIDER_KEYS,
    sliderHaptic,
    sliderValue,
} from "./interaction";
import { WEB_HAPTICS_OPTIONS } from "./options";

interface SliderGesture {
    slider: HTMLElement;
    initialValue: string;
}

export const HapticFeedbackBridge = (): null => {
    const { trigger: pulse, cancel } = useWebHaptics(WEB_HAPTICS_OPTIONS);

    useEffect(() => {
        const reducedMotion = window.matchMedia(
            "(prefers-reduced-motion: reduce)",
        );
        let pointerGesture: (SliderGesture & { pointerId: number }) | null =
            null;
        let keyboardGesture: SliderGesture | null = null;
        const trigger = (type: HapticType | null) => {
            if (
                type &&
                !reducedMotion.matches &&
                document.visibilityState !== "hidden"
            )
                void pulse(type);
        };
        const onPreferenceChange = () => {
            if (reducedMotion.matches || document.visibilityState === "hidden")
                cancel();
        };

        /**
         * Handles ordinary activations outside sliders, whose gestures are tracked
         * separately.
         *
         * @param event - The bubbled click event.
         */
        const onClick = (event: MouseEvent): void => {
            if (!isPlainActivation(event) || nearestSlider(event.target))
                return;
            trigger(interactionHaptic(event.composedPath()));
        };
        const finishSlider = (gesture: SliderGesture | null) => {
            if (
                gesture?.slider.isConnected &&
                gesture.initialValue !== sliderValue(gesture.slider)
            )
                trigger(sliderHaptic(gesture.slider));
        };

        /**
         * Records the slider value before a primary-button gesture can change it.
         *
         * @param event - The pointer event beginning a gesture.
         */
        const onPointerDown = (event: PointerEvent): void => {
            const slider = nearestSlider(event.target);
            if (slider && event.button === 0)
                pointerGesture = {
                    slider,
                    initialValue: sliderValue(slider),
                    pointerId: event.pointerId,
                };
        };

        /**
         * Completes the matching slider gesture and clears its pointer state.
         *
         * @param event - The pointer event ending the gesture.
         */
        const onPointerUp = (event: PointerEvent): void => {
            if (pointerGesture?.pointerId !== event.pointerId) return;
            if (isPlainActivation(event)) finishSlider(pointerGesture);
            pointerGesture = null;
        };
        const onPointerCancel = () => {
            pointerGesture = null;
        };

        /**
         * Captures the initial slider value once so key repeats produce one completed
         * gesture.
         *
         * @param event - The key press targeting the control.
         */
        const onKeyDown = (event: KeyboardEvent): void => {
            const slider = nearestSlider(event.target);
            if (slider && SLIDER_KEYS.has(event.key) && !keyboardGesture)
                keyboardGesture = { slider, initialValue: sliderValue(slider) };
        };

        /**
         * Finishes a keyboard gesture when its adjustment key is released on the same
         * slider.
         *
         * @param event - The key release targeting the control.
         */
        const onKeyUp = (event: KeyboardEvent): void => {
            if (!SLIDER_KEYS.has(event.key)) return;
            if (
                isPlainActivation(event) &&
                keyboardGesture?.slider === nearestSlider(event.target)
            )
                finishSlider(keyboardGesture);
            keyboardGesture = null;
        };
        const onFocusOut = () => {
            // Base UI briefly blurs and refocuses a thumb to restore its focus ring.
            queueMicrotask(() => {
                if (!keyboardGesture?.slider.contains(document.activeElement))
                    keyboardGesture = null;
            });
        };

        const originalSuccess = toast.success;
        const originalError = toast.error;
        const originalWarning = toast.warning;
        toast.success = (...args) => {
            trigger("success");

            return originalSuccess(...args);
        };
        toast.error = (...args) => {
            trigger("error");

            return originalError(...args);
        };
        toast.warning = (...args) => {
            trigger("warning");

            return originalWarning(...args);
        };

        // Bubble after React handles activation; capture only the slider's initial value.
        document.addEventListener("click", onClick);
        document.addEventListener("pointerdown", onPointerDown, true);
        document.addEventListener("pointerup", onPointerUp);
        document.addEventListener("pointercancel", onPointerCancel);
        document.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("keyup", onKeyUp);
        document.addEventListener("focusout", onFocusOut);
        document.addEventListener("visibilitychange", onPreferenceChange);
        reducedMotion.addEventListener("change", onPreferenceChange);

        return () => {
            document.removeEventListener("click", onClick);
            document.removeEventListener("pointerdown", onPointerDown, true);
            document.removeEventListener("pointerup", onPointerUp);
            document.removeEventListener("pointercancel", onPointerCancel);
            document.removeEventListener("keydown", onKeyDown, true);
            document.removeEventListener("keyup", onKeyUp);
            document.removeEventListener("focusout", onFocusOut);
            document.removeEventListener(
                "visibilitychange",
                onPreferenceChange,
            );
            reducedMotion.removeEventListener("change", onPreferenceChange);
            toast.success = originalSuccess;
            toast.error = originalError;
            toast.warning = originalWarning;
            cancel();
        };
    }, [pulse, cancel]);

    return null;
};
