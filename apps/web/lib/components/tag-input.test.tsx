import { TagInput } from "@repo/design-system/components/tag-input";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let container: HTMLDivElement;
let root: Root;
const change = vi.fn();
const pending = vi.fn();
const submit = vi.fn();

function Harness({ minLength = 1 }: { minLength?: number }) {
    const [tags, setTags] = useState<string[]>([]);

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                submit();
            }}
        >
            <label htmlFor="tags">Tags</label>
            <TagInput
                id="tags"
                name="tags"
                value={tags}
                onValueChange={(next) => {
                    setTags(next);
                    change(next);
                }}
                onPendingChange={pending}
                maxTags={2}
                maxLength={30}
                minLength={minLength}
            />
            <button type="submit">Save</button>
        </form>
    );
}
function input() {
    const element = container.querySelector("input");
    if (!element) throw new Error("Tag input missing");

    return element;
}
async function type(text: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input(), text);
        input().dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function key(key: string) {
    await act(async () =>
        input().dispatchEvent(
            new KeyboardEvent("keydown", {
                key,
                bubbles: true,
                cancelable: true,
            }),
        ),
    );
    await act(async () =>
        input().dispatchEvent(
            new KeyboardEvent("keyup", {
                key,
                bubbles: true,
                cancelable: true,
            }),
        ),
    );
}
beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
describe("inner tag input", () => {
    it("keeps phrases intact, removes them accessibly, and does not submit on Enter", async () => {
        await act(async () => root.render(<Harness />));
        await type("public transport, WA");
        expect(pending).toHaveBeenLastCalledWith(true);
        await key("Enter");
        expect(change).toHaveBeenLastCalledWith(["public transport, WA"]);
        expect(pending).toHaveBeenLastCalledWith(false);
        expect(submit).not.toHaveBeenCalled();
        const remove = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Remove public transport, WA"]',
        );
        expect(remove).not.toBeNull();
        await act(async () => remove?.click());
        expect(change).toHaveBeenLastCalledWith([]);
        expect(document.activeElement).toBe(input());
    });
    it("commits on blur, ignores duplicates and enforces the entry limit", async () => {
        await act(async () => root.render(<Harness />));
        await type("home");
        await act(async () =>
            input().dispatchEvent(
                new FocusEvent("focusout", { bubbles: true }),
            ),
        );
        expect(change).toHaveBeenLastCalledWith(["home"]);
        await type("home");
        await key("Enter");
        expect(change).toHaveBeenCalledTimes(1);
        expect(pending).toHaveBeenLastCalledWith(false);
        await type("recurring");
        await key("Enter");
        expect(change).toHaveBeenLastCalledWith(["home", "recurring"]);
        expect(input().disabled).toBe(true);
        await act(async () =>
            container
                .querySelector<HTMLButtonElement>(
                    'button[aria-label="Remove home"]',
                )
                ?.click(),
        );
        expect(input().disabled).toBe(false);
        expect(document.activeElement).toBe(input());
    });
    it("retains invalid phrases and blocks form submission until corrected", async () => {
        await act(async () => root.render(<Harness minLength={2} />));
        await type("x");
        await key("Enter");
        expect(change).not.toHaveBeenCalled();
        expect(input().value).toBe("x");
        expect(input().checkValidity()).toBe(false);
        expect(container.querySelector('[role="alert"]')?.textContent).toBe(
            "Use at least 2 characters.",
        );
        await type("monthly");
        await key("Enter");
        expect(change).toHaveBeenLastCalledWith(["monthly"]);
        expect(input().checkValidity()).toBe(true);
        expect(container.querySelector('[role="alert"]')).toBeNull();
    });
    it("handles empty keyboard navigation and removes the active chip", async () => {
        await act(async () => root.render(<Harness />));
        await key("ArrowLeft");
        await key("Backspace");
        await key("Enter");
        expect(change).not.toHaveBeenCalled();
        expect(container.querySelector('[role="alert"]')).toBeNull();
        await type("home");
        await key("Enter");
        await key("ArrowLeft");
        await key("Delete");
        expect(change).toHaveBeenLastCalledWith([]);
    });
    it("preserves existing chips when editing text or composing a phrase", async () => {
        await act(async () => root.render(<Harness />));
        await type("home");
        await key("Enter");
        await key("ArrowLeft");
        await type("monthly");
        change.mockClear();
        for (const key of [
            "ArrowLeft",
            "ArrowRight",
            "Home",
            "End",
            "Backspace",
            "Delete",
        ]) {
            const event = new KeyboardEvent("keydown", {
                key,
                bubbles: true,
                cancelable: true,
            });
            await act(async () => input().dispatchEvent(event));
            expect(event.defaultPrevented).toBe(false);
        }
        await act(async () =>
            input().dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "Enter",
                    isComposing: true,
                    bubbles: true,
                    cancelable: true,
                }),
            ),
        );
        expect(input().value).toBe("monthly");
        expect(change).not.toHaveBeenCalled();
        expect(
            container.querySelector('button[aria-label="Remove home"]'),
        ).not.toBeNull();
    });
});
