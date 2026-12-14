import { SaveIn1PasswordButton } from "@repo/design-system/components/1password/save";
import {
    ColorPicker,
    ColorPickerSwatches,
    formatColor,
    parseColor,
} from "@repo/design-system/components/color-picker";
import {
    EmojiPicker,
    EmojiPickerList,
    EmojiPickerSkinTone,
    EmojiPickerTrigger,
} from "@repo/design-system/components/emoji-picker";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CategoryColorPicker } from "../../app/components/settings/preferences/categories/dialog/color-picker";

let form: HTMLFormElement;
let root: Root;

beforeEach(() => {
    form = document.createElement("form");
    document.body.append(form);
    root = createRoot(form);
});

afterEach(async () => {
    await act(async () => root.unmount());
    form.remove();
    vi.useRealTimers();
});

/** Models forward Tab in jsdom using the actual rendered controls' tab order. */
const tab = async (): Promise<void> => {
    const stops = [...form.querySelectorAll<HTMLElement>("*")].filter(
        (node) => node.tabIndex >= 0 && !node.matches(":disabled"),
    );
    const current =
        document.activeElement instanceof HTMLElement
            ? stops.indexOf(document.activeElement)
            : -1;

    await act(async () => stops[current + 1]?.focus());
};

it("enters the category list once, selects by keyboard and tabs to the custom colour", async () => {
    const change = vi.fn();

    await act(async () =>
        root.render(
            <CategoryColorPicker
                name="colour"
                value="#ef4444"
                onValueChange={change}
            />,
        ),
    );

    await tab();
    const list = form.querySelector('[role="listbox"]');
    expect(document.activeElement).toBe(list);

    for (const key of ["ArrowRight", " "])
        await act(async () => {
            list?.dispatchEvent(
                new KeyboardEvent("keydown", { key, bubbles: true }),
            );
        });

    expect(change).toHaveBeenCalledWith("#f97316");

    await tab();
    expect(document.activeElement).toBe(
        form.querySelector('[aria-label="Custom color"]'),
    );
});

it("restores both submitted values immediately unless reset was cancelled", async () => {
    vi.useFakeTimers();
    const emojis = ["😀", "😃"].map((emoji) => ({
        id: emoji,
        emoji,
        label: emoji,
        category: "smileys",
        version: 1,
        tags: [],
        shortcodes: [],
    }));

    await act(async () =>
        root.render(
            <>
                <ColorPicker name="colour" defaultValue="#ff0000">
                    <ColorPickerSwatches colors={["#ff0000", "#0000ff"]} />
                </ColorPicker>

                <EmojiPicker
                    name="emoji"
                    defaultValue="😀"
                    data={{ locale: "en", emojis, categories: {} }}
                    emojiVersion={16}
                    recentStorageKey={null}
                >
                    <EmojiPickerTrigger />

                    <EmojiPickerList />

                    <EmojiPickerSkinTone />
                </EmojiPicker>
            </>,
        ),
    );

    expect(form.querySelector("button button")).toBeNull();
    const options = [...form.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(options).toHaveLength(4);
    expect(options.every((option) => option.tabIndex < 0)).toBe(true);

    await act(async () => {
        options[1].click();
        options[3].click();
    });

    // A later listener can still cancel the entire native reset
    form.addEventListener("reset", (event) => event.preventDefault(), {
        once: true,
    });
    await act(async () => {
        form.reset();
        vi.advanceTimersByTime(1);
    });

    expect([...new FormData(form).values()]).toEqual(["#0000ff", "😃"]);

    await act(async () => {
        form.reset();
        expect([...new FormData(form).values()]).toEqual(["#ff0000", "😀"]);
        vi.advanceTimersByTime(1);
    });

    expect(options[0].getAttribute("aria-selected")).toBe("true");
    expect(options[2].getAttribute("aria-selected")).toBe("true");
});

it("rejects inherited colour spaces and retains every alpha byte", () => {
    expect(parseColor("color(constructor 1 0 0)")).toBeNull();
    expect(parseColor("color(srgb 1 0 0)")).toEqual(parseColor("#ff0000"));

    for (let byte = 0; byte <= 255; byte++) {
        const colour = parseColor(
            `#ff0000${byte.toString(16).padStart(2, "0")}`,
        );
        if (!colour) throw new Error("Invalid test colour");

        for (const format of ["rgb", "oklch"] as const) {
            const copy = parseColor(formatColor(colour, format));
            expect(copy?.alpha).toBeCloseTo(byte / 255, 2);
            expect(Math.round((copy?.alpha ?? -1) * 255)).toBe(byte);
        }
    }
});

it("activates a connected 1Password shadow button for each new request", async () => {
    const requests: string[] = [];

    // Read the real vendor button at the instant the extension would inspect it
    const onActivate = (): void => {
        const host = form.querySelector("onepassword-save-button");
        const inner = host?.shadowRoot?.querySelector<HTMLButtonElement>(
            "[data-onepassword-save-request]",
        );

        if (inner) requests.push(JSON.parse(atob(inner.value)).title);
    };

    document.addEventListener("OPButtonAdded", onActivate);

    try {
        for (const title of ["First", "Second"]) {
            await act(async () => {
                root.render(
                    <SaveIn1PasswordButton
                        type="api-key"
                        saveRequest={{ title, fields: [] }}
                    />,
                );
            });
            await act(async () => vi.dynamicImportSettled());
        }

        expect(requests).toEqual(["First", "Second"]);
    } finally {
        document.removeEventListener("OPButtonAdded", onActivate);
    }
});
