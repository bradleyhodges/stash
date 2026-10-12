"use client";

import { useEffect, useRef } from "react";
import { useWebHaptics } from "web-haptics/react";

/** Draw attention to the explicit discard action without losing the draft. */
export function useDiscardFeedback() {
    const button = useRef<HTMLButtonElement>(null);
    const animation = useRef<Animation | null>(null);
    const { trigger, cancel } = useWebHaptics();
    useEffect(
        () => () => {
            animation.current?.cancel();
            cancel();
        },
        [cancel],
    );

    return {
        button,
        stop() {
            animation.current?.cancel();
            cancel();
        },
        signal() {
            button.current?.focus({ preventScroll: true });
            animation.current?.cancel();
            cancel();
            if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
                return;
            animation.current =
                button.current?.animate?.(
                    [
                        { transform: "translate(0, 0) scale(1)" },
                        ...Array.from({ length: 12 }, (_, index) => ({
                            transform: `translate(${index % 2 ? -2 : 2}px, ${index % 3 ? 1.5 : -1.5}px) scale(1.035)`,
                        })),
                        { transform: "translate(0, 0) scale(1)" },
                    ],
                    { duration: 1000, easing: "ease-in-out" },
                ) ?? null;
            void trigger(
                Array.from({ length: 12 }, (_, index) => ({
                    duration: 15,
                    delay: index ? 65 : 0,
                    intensity: 0.65,
                })),
            )?.catch(() => undefined);
        },
    };
}

/** Include unnamed selectors as well as submitted fields; ignore submit controls. */
export function formSnapshot(form: HTMLFormElement) {
    const submitted = Array.from(new FormData(form), ([name, value]) => [
        name,
        typeof value === "string" ? value : `${value.name}:${value.size}`,
    ]);
    submitted.sort(
        ([nameA, valueA], [nameB, valueB]) =>
            nameA.localeCompare(nameB) || valueA.localeCompare(valueB),
    );
    return JSON.stringify([
        submitted,
        Array.from(
            form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
                'input:not([name]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea:not([name])',
            ),
            (node) => node.value,
        ),
        Array.from(
            form.querySelectorAll('[role="combobox"]'),
            (node) => node.textContent,
        ),
    ]);
}
