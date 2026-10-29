export type HapticType =
    | "success"
    | "warning"
    | "error"
    | "light"
    | "medium"
    | "heavy"
    | "selection";

const priority: readonly HapticType[] = [
    "error",
    "warning",
    "success",
    "heavy",
    "medium",
    "selection",
    "light",
];

/** Resolve nested feedback once, with disabled controls and opt-outs taking precedence. */
export function interactionHaptic(
    path: Iterable<EventTarget>,
): HapticType | null {
    const candidates = new Set<string>();
    for (const node of path) {
        if (!(node instanceof Element)) continue;
        if (
            node.matches(
                ':disabled, [aria-disabled="true"], [data-disabled], [inert], [data-haptic="none"]',
            )
        ) {
            return null;
        }
        const candidate = node.getAttribute("data-haptic");
        if (candidate) candidates.add(candidate);
    }

    return priority.find((type) => candidates.has(type)) ?? null;
}

/** Ignore modified navigation gestures such as opening a link in another tab. */
export function isPlainActivation(event: MouseEvent | KeyboardEvent): boolean {
    return (
        !event.defaultPrevented &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        (!(event instanceof MouseEvent) || event.button === 0)
    );
}

export function nearestSlider(target: EventTarget | null): HTMLElement | null {
    return target instanceof Element
        ? target.closest('[data-slot="slider"]')
        : null;
}

export const sliderKeys = new Set([
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "Home",
    "End",
    "PageUp",
    "PageDown",
]);

/** Read all thumbs so range sliders also report a change to either endpoint. */
export function sliderValue(slider: HTMLElement): string {
    return Array.from(
        slider.querySelectorAll('input[type="range"], [role="slider"]'),
        (thumb) =>
            thumb instanceof HTMLInputElement
                ? thumb.value
                : thumb.getAttribute("aria-valuenow"),
    ).join(",");
}

export function sliderHaptic(slider: HTMLElement): HapticType | null {
    const path: Element[] = [];
    for (let node: Element | null = slider; node; node = node.parentElement)
        path.push(node);

    return interactionHaptic(path);
}
