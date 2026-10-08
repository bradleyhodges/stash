"use client";

import * as React from "react";
import { toast } from "sonner";
import { useWebHaptics } from "web-haptics/react";
import { WEB_HAPTICS_OPTIONS } from "./options";

type HapticType =
    | "success"
    | "warning"
    | "error"
    | "light"
    | "medium"
    | "heavy"
    | "selection";

const HAPTIC_PRIORITY: readonly HapticType[] = [
    "error",
    "warning",
    "success",
    "heavy",
    "medium",
    "selection",
    "light",
];

const HAPTIC_TYPES = new Set<HapticType>(HAPTIC_PRIORITY);

const SLIDER_KEYBOARD_KEYS = new Set([
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "Home",
    "End",
    "PageUp",
    "PageDown",
]);

const isHapticType = (value: string | undefined): value is HapticType => {
    if (!value) {
        return false;
    }

    return HAPTIC_TYPES.has(value as HapticType);
};

const getEventHaptics = (event: Event) => {
    const types: HapticType[] = [];
    const selectedTypes = new Set<HapticType>();

    for (const node of event.composedPath()) {
        if (!(node instanceof HTMLElement)) {
            continue;
        }

        const candidate = node.dataset.haptic;

        if (!isHapticType(candidate)) {
            continue;
        }

        if (!selectedTypes.has(candidate)) {
            selectedTypes.add(candidate);
            types.push(candidate);
        }
    }

    return types;
};

const resolveHapticType = (types: HapticType[]) => {
    const selectedTypes = new Set(types);

    for (const preferredType of HAPTIC_PRIORITY) {
        if (selectedTypes.has(preferredType)) {
            return preferredType;
        }
    }

    return null;
};

const getNearestSlot = (target: EventTarget | null, slot: string) => {
    if (!(target instanceof Element)) {
        return null;
    }

    return target.closest<HTMLElement>(`[data-slot="${slot}"]`);
};

const HapticFeedbackBridge = () => {
    const haptic = useWebHaptics(WEB_HAPTICS_OPTIONS);
    const triggerRef = React.useRef(haptic.trigger);

    React.useEffect(() => {
        triggerRef.current = haptic.trigger;
    }, [haptic.trigger]);

    React.useEffect(() => {
        const trigger = (type: HapticType) => {
            void triggerRef.current(type);
        };

        const onClick = (event: MouseEvent) => {
            if (getNearestSlot(event.target, "slider")) {
                return;
            }

            const selectedType = resolveHapticType(getEventHaptics(event));

            if (!selectedType) {
                return;
            }

            trigger(selectedType);
        };

        const onPointerUp = (event: PointerEvent) => {
            const slider = getNearestSlot(event.target, "slider");

            if (!slider) {
                return;
            }

            const sliderHaptic = slider.dataset.haptic;

            if (!isHapticType(sliderHaptic)) {
                return;
            }

            trigger(sliderHaptic);
        };

        const onKeyUp = (event: KeyboardEvent) => {
            if (!SLIDER_KEYBOARD_KEYS.has(event.key)) {
                return;
            }

            const sliderThumb = getNearestSlot(event.target, "slider-thumb");

            if (!sliderThumb) {
                return;
            }

            const slider = sliderThumb.closest<HTMLElement>(
                '[data-slot="slider"]',
            );
            const sliderHaptic = slider?.dataset.haptic;

            if (!isHapticType(sliderHaptic)) {
                return;
            }

            trigger(sliderHaptic);
        };

        document.addEventListener("click", onClick, { capture: true });
        document.addEventListener("pointerup", onPointerUp, { capture: true });
        document.addEventListener("keyup", onKeyUp, { capture: true });

        return () => {
            document.removeEventListener("click", onClick, { capture: true });
            document.removeEventListener("pointerup", onPointerUp, {
                capture: true,
            });
            document.removeEventListener("keyup", onKeyUp, { capture: true });
        };
    }, []);

    React.useEffect(() => {
        const trigger = (type: HapticType) => {
            void triggerRef.current(type);
        };

        const toastApi = toast as typeof toast & {
            success: typeof toast.success;
            error: typeof toast.error;
            warning: typeof toast.warning;
        };

        const originalSuccess = toastApi.success.bind(toast);
        const originalError = toastApi.error.bind(toast);
        const originalWarning = toastApi.warning.bind(toast);

        toastApi.success = (...args) => {
            trigger("success");
            return originalSuccess(...args);
        };

        toastApi.error = (...args) => {
            trigger("error");
            return originalError(...args);
        };

        toastApi.warning = (...args) => {
            trigger("warning");
            return originalWarning(...args);
        };

        return () => {
            toastApi.success = originalSuccess;
            toastApi.error = originalError;
            toastApi.warning = originalWarning;
        };
    }, []);

    return null;
};

export { HapticFeedbackBridge };
