const HAPTIC_PRIORITY: readonly HapticType[] = [
    "error",
    "warning",
    "success",
    "heavy",
    "medium",
    "selection",
    "light",
];

export const SLIDER_KEYS = new Set([
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "Home",
    "End",
    "PageUp",
    "PageDown",
]);
export type HapticType =
    | "success"
    | "warning"
    | "error"
    | "light"
    | "medium"
    | "heavy"
    | "selection";

/** Resolve nested feedback once, with disabled controls and opt-outs taking precedence. */
export const interactionHaptic = (
    path: Iterable<EventTarget>,
): HapticType | null => {
    const candidates = new Set<string>();
    for (const node of path) {
        if (!(node instanceof Element)) continue;
        if (
            node.matches(
                ':disabled, [aria-disabled="true"], [data-disabled], [inert], [data-haptic="none"]',
            )
        )
            return null;
        const candidate = node.getAttribute("data-haptic");
        if (candidate) candidates.add(candidate);
    }

    return HAPTIC_PRIORITY.find((type) => candidates.has(type)) ?? null;
};

/** Ignore modified navigation gestures such as opening a link in another tab. */
export const isPlainActivation = (
    event: MouseEvent | KeyboardEvent,
): boolean => {
    return (
        !event.defaultPrevented &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (!(event instanceof MouseEvent) || event.button === 0)
    );
};

export const nearestSlider = (
    target: EventTarget | null,
): HTMLElement | null =>
    target instanceof Element ? target.closest('[data-slot="slider"]') : null;

/** Read all thumbs so range sliders also report a change to either endpoint. */
export const sliderValue = (slider: HTMLElement): string => {
    return Array.from(
        slider.querySelectorAll('input[type="range"], [role="slider"]'),
        (thumb) =>
            thumb instanceof HTMLInputElement
                ? thumb.value
                : thumb.getAttribute("aria-valuenow"),
    ).join(",");
};

/**
 * Resolves slider feedback along its ancestor path, where a parent can set the effect.
 *
 * @param slider - The native or ARIA slider receiving the gesture.
 *
 * @returns The configured feedback, if enabled.
 */
export const sliderHaptic = (slider: HTMLElement): HapticType | null => {
    const path: Element[] = [];
    for (let node: Element | null = slider; node; node = node.parentElement)
        path.push(node);

    return interactionHaptic(path);
};
