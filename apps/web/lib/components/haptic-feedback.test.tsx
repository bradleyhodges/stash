import { Slider } from "@repo/design-system/components/slider";
import { act, type ReactNode, StrictMode, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HapticFeedbackBridge } from "../../app/components/haptics/haptic-feedback-bridge";

const feedback = vi.hoisted(() => ({ trigger: vi.fn(), cancel: vi.fn() }));
vi.mock("web-haptics/react", () => ({ useWebHaptics: () => feedback }));
vi.mock("sonner", () => ({
    toast: {
        success: vi.fn(() => 1),
        error: vi.fn(() => 2),
        warning: vi.fn(() => 3),
    },
}));

let root: Root;
let container: HTMLDivElement;
let reduced = false;
let preferenceListeners: Set<EventListener>;
const originalToasts = {
    success: toast.success,
    error: toast.error,
    warning: toast.warning,
};

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.clearAllMocks();
    reduced = false;
    preferenceListeners = new Set();
    vi.stubGlobal(
        "matchMedia",
        vi.fn(() => ({
            get matches() {
                return reduced;
            },
            addEventListener: (_: string, listener: EventListener) =>
                preferenceListeners.add(listener),
            removeEventListener: (_: string, listener: EventListener) =>
                preferenceListeners.delete(listener),
        })),
    );
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

async function render(children: ReactNode) {
    await act(async () =>
        root.render(
            <StrictMode>
                <HapticFeedbackBridge />
                {children}
            </StrictMode>,
        ),
    );
}

function button() {
    const element = container.querySelector("button");
    if (!element) throw new Error("Missing action");

    return element;
}

async function click(options: MouseEventInit = {}) {
    await act(async () =>
        button().dispatchEvent(
            new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                ...options,
            }),
        ),
    );
}

it("resolves nested feedback once after React accepts the action", async () => {
    const action = vi.fn();
    await render(
        <div data-haptic="light">
            <button type="button" data-haptic="medium" onClick={action}>
                Save
            </button>
        </div>,
    );
    await click();
    expect(action).toHaveBeenCalledOnce();
    expect(feedback.trigger).toHaveBeenCalledExactlyOnceWith("medium");
});

it("respects preventDefault in the React click handler", async () => {
    await render(
        <button
            type="button"
            data-haptic="medium"
            onClick={(event) => event.preventDefault()}
        >
            Cancel activation
        </button>,
    );
    await click();
    expect(feedback.trigger).not.toHaveBeenCalled();
});

it.each(["child", "ancestor"])(
    "honors an explicit %s opt-out",
    async (position) => {
        await render(
            <div data-haptic={position === "ancestor" ? "none" : "medium"}>
                <button
                    type="button"
                    data-haptic={position === "child" ? "none" : "light"}
                >
                    Silent
                </button>
            </div>,
        );
        await click();
        expect(feedback.trigger).not.toHaveBeenCalled();
    },
);

it.each(["native", "aria", "fieldset", "inert"])(
    "suppresses %s disabled controls",
    async (kind) => {
        await render(
            <fieldset disabled={kind === "fieldset"} inert={kind === "inert"}>
                <button
                    type="button"
                    data-haptic="medium"
                    disabled={kind === "native"}
                    aria-disabled={kind === "aria"}
                >
                    Unavailable
                </button>
            </fieldset>,
        );
        await click();
        expect(feedback.trigger).not.toHaveBeenCalled();
    },
);

it.each([
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { shiftKey: true },
    { button: 1 },
])("ignores modified activation %j", async (modifiers) => {
    await render(
        <button type="button" data-haptic="light">
            Open
        </button>,
    );
    await click(modifiers);
    expect(feedback.trigger).not.toHaveBeenCalled();
});

it("honors reduced motion on mount and when the preference changes", async () => {
    reduced = true;
    await render(
        <button type="button" data-haptic="medium">
            Save
        </button>,
    );
    await click();
    toast.success("Saved");
    expect(feedback.trigger).not.toHaveBeenCalled();
    reduced = false;
    await click();
    expect(feedback.trigger).toHaveBeenCalledExactlyOnceWith("medium");
    feedback.cancel.mockClear();
    reduced = true;
    for (const listener of preferenceListeners) listener(new Event("change"));
    expect(feedback.cancel).toHaveBeenCalledOnce();
    toast.error("Failed");
    expect(feedback.trigger).toHaveBeenCalledTimes(1);
});

it("forwards toast arguments and restores original methods on cleanup", async () => {
    await render(null);
    expect(toast.success("Saved", { duration: 3000 })).toBe(1);
    expect(originalToasts.success).toHaveBeenCalledExactlyOnceWith("Saved", {
        duration: 3000,
    });
    expect(feedback.trigger).toHaveBeenCalledExactlyOnceWith("success");
    await act(async () => root.render(null));
    expect(toast.success).toBe(originalToasts.success);
    expect(toast.error).toBe(originalToasts.error);
    expect(toast.warning).toBe(originalToasts.warning);
    expect(preferenceListeners.size).toBe(0);
});

it("does not emit feedback while the document is hidden", async () => {
    await render(
        <button type="button" data-haptic="medium">
            Save
        </button>,
    );
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await click();
    toast.warning("Attention");
    expect(feedback.trigger).not.toHaveBeenCalled();
});

function TestSlider() {
    const [value, setValue] = useState(0);

    return (
        <div data-slot="slider" data-haptic="selection">
            <button
                type="button"
                role="slider"
                aria-label="Amount"
                aria-valuenow={value}
                aria-valuemin={0}
                aria-valuemax={1}
                data-slot="slider-thumb"
                onKeyDown={(event) => {
                    if (event.key === "ArrowRight") {
                        event.preventDefault();
                        setValue(1);
                    }
                }}
                onPointerDown={() => setValue(1)}
            >
                Amount
            </button>
        </div>
    );
}

it("emits one slider selection only when a keyboard gesture changes the value", async () => {
    await render(<TestSlider />);
    const step = async () => {
        await act(async () =>
            button().dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "ArrowRight",
                    bubbles: true,
                    cancelable: true,
                }),
            ),
        );
        await act(async () =>
            button().dispatchEvent(
                new KeyboardEvent("keyup", {
                    key: "ArrowRight",
                    bubbles: true,
                    cancelable: true,
                }),
            ),
        );
        await click();
    };
    await step();
    expect(feedback.trigger).toHaveBeenCalledExactlyOnceWith("selection");
    await step();
    expect(feedback.trigger).toHaveBeenCalledTimes(1);
});

it("completes a slider drag outside its bounds without duplicating the following click", async () => {
    await render(<TestSlider />);
    await act(async () =>
        button().dispatchEvent(
            new MouseEvent("pointerdown", { bubbles: true, button: 0 }),
        ),
    );
    await act(async () =>
        document.dispatchEvent(
            new MouseEvent("pointerup", { bubbles: true, button: 0 }),
        ),
    );
    await click();
    expect(feedback.trigger).toHaveBeenCalledExactlyOnceWith("selection");
});

it("does not confirm a cancelled slider gesture", async () => {
    await render(<TestSlider />);
    await act(async () =>
        button().dispatchEvent(
            new MouseEvent("pointerdown", { bubbles: true, button: 0 }),
        ),
    );
    await act(async () =>
        document.dispatchEvent(new Event("pointercancel", { bubbles: true })),
    );
    await act(async () =>
        document.dispatchEvent(
            new MouseEvent("pointerup", { bubbles: true, button: 0 }),
        ),
    );
    expect(feedback.trigger).not.toHaveBeenCalled();
});

it("integrates with the shared slider's keyboard change handling", async () => {
    await render(
        <Slider aria-label="Amount" defaultValue={0} min={0} max={10} />,
    );
    const thumb = container.querySelector<HTMLInputElement>(
        'input[type="range"]',
    );
    if (!thumb) throw new Error("Missing slider thumb");
    await act(async () =>
        thumb.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "ArrowRight",
                bubbles: true,
                cancelable: true,
            }),
        ),
    );
    await act(async () =>
        thumb.dispatchEvent(
            new KeyboardEvent("keyup", {
                key: "ArrowRight",
                bubbles: true,
                cancelable: true,
            }),
        ),
    );
    expect(thumb.value).toBe("1");
    expect(feedback.trigger).toHaveBeenCalledExactlyOnceWith("selection");
});
