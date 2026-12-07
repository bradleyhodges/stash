"use client";

import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { useWebHaptics } from "web-haptics/react";

/** Visible while the discard control is shaking. The button's own text and ring use stronger utilities, including on focus. */
const SIGNAL_CLASS_NAME =
    "border-red-600/30 bg-red-600/10 !text-red-700 ring-red-600/30 focus:ring-red-600/30 focus-visible:ring-red-600/30 not-disabled:hover:bg-red-600/10";

type DiscardFeedback = {
    button: RefObject<HTMLButtonElement | null>;
    className: string | undefined;
    stop: () => void;
    signal: () => void;
};

/** Draw attention to the explicit discard action without losing the draft. */
export const useDiscardFeedback = (): DiscardFeedback => {
    const button = useRef<HTMLButtonElement>(null);
    const animation = useRef<Animation | null>(null);
    const { trigger, cancel } = useWebHaptics();
    const [signaling, setSignaling] = useState(false);
    useEffect(
        () => () => {
            animation.current?.cancel();
            cancel();
        },
        [cancel],
    );

    return {
        button,
        className: signaling ? SIGNAL_CLASS_NAME : undefined,
        /** Cancels pending motion and haptics and clears the active feedback state. */
        stop: (): void => {
            animation.current?.cancel();
            cancel();
            setSignaling(false);
        },

        /** Focuses the discard control and plays feedback when motion is allowed. */
        signal: (): void => {
            button.current?.focus({ preventScroll: true });
            animation.current?.cancel();
            cancel();
            if (
                window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
            ) {
                setSignaling(false);

                return;
            }
            const next =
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
            animation.current = next;
            setSignaling(next !== null);

            // Let only the current animation clear its feedback state
            const release = (): void => {
                if (animation.current === next) setSignaling(false);
            };
            next?.addEventListener("finish", release);
            next?.addEventListener("cancel", release);

            // Haptic feedback is optional on devices that cannot play it
            void trigger(
                Array.from({ length: 12 }, (_, index) => ({
                    duration: 15,
                    delay: index ? 65 : 0,
                    intensity: 0.65,
                })),
            )?.catch(() => undefined);
        },
    };
};

/** Include unnamed selectors as well as submitted fields; ignore submit controls. */
export const formSnapshot = (form: HTMLFormElement): string =>
    serializeSnapshot(captureSnapshot(form));

/** Registered controls mounted later have their own default-value tracking. */
export const createFormChangeTracker = (
    form: HTMLFormElement,
): ((
    registeredFields: ReadonlyMap<string, { node: Element | null }>,
) => boolean) => {
    const initial = captureSnapshot(form);
    const initialNames = new Set(initial.submitted.map(([name]) => name));
    const initialNodes = new Set([
        ...initial.unnamed.map(({ node }) => node),
        ...initial.comboboxes.map(({ node }) => node),
    ]);
    const baseline = serializeSnapshot(initial);

    return (
        registeredFields: ReadonlyMap<string, { node: Element | null }>,
    ) => {
        const registeredNodes = new Set<Element>();
        const originalFieldNodes = new Set<Element>();
        for (const [name, { node }] of registeredFields) {
            if (!node) continue;
            registeredNodes.add(node);
            if (initialNames.has(name)) originalFieldNodes.add(node);
        }
        const includeControl = ({ node }: { node: Element }) =>
            initialNodes.has(node) ||
            originalFieldNodes.has(node) ||
            !registeredNodes.has(node);
        const current = captureSnapshot(form);

        return (
            baseline !==
            serializeSnapshot({
                submitted: current.submitted.filter(
                    ([name]) =>
                        initialNames.has(name) || !registeredFields.has(name),
                ),
                unnamed: current.unnamed.filter(includeControl),
                comboboxes: current.comboboxes.filter(includeControl),
            })
        );
    };
};

const fileIds = new WeakMap<File, number>();

let nextFileId = 1;

/** Identify each selected file while treating generated empty form entries as stable. */
const snapshotValue = (value: FormDataEntryValue): string | number => {
    if (typeof value === "string") return value;
    if (!value.name && value.size === 0) return 0;

    const existing = fileIds.get(value);
    if (existing !== undefined) return existing;

    const id = nextFileId++;
    fileIds.set(value, id);

    return id;
};

type FormSnapshot = {
    submitted: [string, string | number][];
    unnamed: { node: HTMLInputElement | HTMLTextAreaElement; value: string }[];
    comboboxes: { node: Element; value: string }[];
};

/** Capture submitted values and display-only controls for draft comparison. */
const captureSnapshot = (form: HTMLFormElement): FormSnapshot => {
    const submitted = Array.from(
        new FormData(form),
        ([name, value]): [string, string | number] => [
            name,
            snapshotValue(value),
        ],
    );
    submitted.sort(
        ([nameA, valueA], [nameB, valueB]) =>
            nameA.localeCompare(nameB) ||
            String(valueA).localeCompare(String(valueB)),
    );

    return {
        submitted,
        unnamed: Array.from(
            form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
                'input:not([name]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea:not([name])',
            ),
            (node) => ({ node, value: node.value }),
        ),
        comboboxes: Array.from(
            form.querySelectorAll('[role="combobox"]'),
            (node) => ({ node, value: node.textContent }),
        ),
    };
};

const serializeSnapshot = (snapshot: ReturnType<typeof captureSnapshot>) => {
    return JSON.stringify([
        snapshot.submitted,
        snapshot.unnamed.map(({ value }) => value),
        snapshot.comboboxes.map(({ value }) => value),
    ]);
};
