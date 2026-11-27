import { act, StrictMode, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { EntryDialog } from "../../app/components/wealth/forms/entry-dialog";
import { Field } from "../../app/components/wealth/forms/field";
import { useUnsavedChanges } from "../wealth/use-unsaved-changes";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" } },
}));
let root: Root, container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (media: string) => ({
            matches: false,
            media,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    history.replaceState({}, "", "/property?sort=name#all");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});
function button(label: string) {
    const result = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((b) => b.textContent === label);
    if (!result) throw new Error(`Missing ${label}`);

    return result;
}
async function traverse(direction: "back" | "forward") {
    await act(async () => {
        const changed = new Promise((resolve) =>
            window.addEventListener("popstate", resolve, { once: true }),
        );
        history[direction]();
        await changed;
    });
}
const dialog = (onOpen = vi.fn()) => (
    <EntryDialog
        title="Edit home"
        url="/property/home"
        returnUrl="/property"
        onOpen={onOpen}
        onSubmit={async () => {}}
    >
        <Field name="name" label="Name" defaultValue="Home" />
    </EntryDialog>
);

const GuardedPage = () => {
    useUnsavedChanges(() => false);

    return dialog();
};

/** Initialise the parent draft before the uncontrolled field reads its default. */
const InitialDraftDialog = () => {
    const [name, setName] = useState("");

    return (
        <EntryDialog
            initiallyOpen
            title="Edit home"
            onOpen={() => setName("Saved home")}
            onSubmit={async () => {}}
        >
            <input name="name" defaultValue={name} />
        </EntryDialog>
    );
};

it("changes the URL on opening and restores the dialog through Back and Forward", async () => {
    const opened = vi.fn();
    await act(async () => root.render(dialog(opened)));
    await act(async () => button("Edit home").click());
    expect(location.pathname).toBe("/property/home");
    expect(location.hash).toBe("#all");
    expect(document.querySelector('[role="dialog"][data-open]')).not.toBeNull();
    expect(opened).toHaveBeenCalledTimes(1);
    await traverse("back");
    expect(location.pathname + location.search + location.hash).toBe(
        "/property?sort=name#all",
    );
    expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
    await traverse("forward");
    expect(document.querySelector('[role="dialog"][data-open]')).not.toBeNull();
    expect(opened).toHaveBeenCalledTimes(2);
    await act(async () => {
        const changed = new Promise((resolve) =>
            window.addEventListener("popstate", resolve, { once: true }),
        );
        button("Cancel").click();
        await changed;
    });
    expect(location.pathname + location.search + location.hash).toBe(
        "/property?sort=name#all",
    );
});

it("opens only one copy on a direct new URL, including Strict Mode", async () => {
    history.replaceState({}, "", "/property/new?source=overview");
    const opened = vi.fn();
    await act(async () =>
        root.render(
            <StrictMode>
                {["Add home", "Add first home"].map((title) => (
                    <EntryDialog
                        key={title}
                        title={title}
                        url="/property/new"
                        returnUrl="/property"
                        onOpen={opened}
                        onSubmit={async () => {}}
                    >
                        <Field name="name" label="Name" />
                    </EntryDialog>
                ))}
            </StrictMode>,
        ),
    );
    expect(
        document.querySelectorAll('[role="dialog"][data-open]'),
    ).toHaveLength(1);
    expect(opened).toHaveBeenCalledTimes(1);
    await act(async () => button("Cancel").click());
    expect(location.pathname).toBe("/property");
    expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
});

it("starts one session when an initially open dialog also matches the URL", async () => {
    history.replaceState({}, "", "/property/home");
    const opened = vi.fn();
    await act(async () =>
        root.render(
            <StrictMode>
                <EntryDialog
                    initiallyOpen
                    title="Edit home"
                    url="/property/home"
                    onOpen={opened}
                    onSubmit={async () => {}}
                >
                    <Field name="name" label="Name" defaultValue="Home" />
                </EntryDialog>
            </StrictMode>,
        ),
    );
    expect(document.querySelector('[role="dialog"][data-open]')).not.toBeNull();
    expect(opened).toHaveBeenCalledTimes(1);
});

it("mounts uncontrolled fields with the initial draft supplied by the parent", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await act(async () => root.render(<InitialDraftDialog />));
    expect(
        document.querySelector<HTMLInputElement>('input[name="name"]')?.value,
    ).toBe("Saved home");
    await act(async () => button("Cancel").click());
    expect(confirm).not.toHaveBeenCalled();
});

it("leaves the current route alone when a submitted dialog unmounts before completion", async () => {
    let finish!: () => void;
    const submit = vi.fn(
        () =>
            new Promise<void>((resolve) => {
                finish = resolve;
            }),
    );
    const close = vi.fn();
    await act(async () =>
        root.render(
            <EntryDialog
                initiallyOpen
                title="Edit home"
                onClose={close}
                onSubmit={submit}
            >
                <Field name="name" label="Name" defaultValue="Home" />
            </EntryDialog>,
        ),
    );
    await act(async () => button("Save").click());
    expect(submit).toHaveBeenCalledTimes(1);

    await act(async () => root.render(null));
    await act(async () => finish());
    expect(close).not.toHaveBeenCalled();
});

it("keeps nested actions on the primary URL and blocks dirty Close", async () => {
    await act(async () =>
        root.render(
            <EntryDialog
                title="Edit home"
                url="/property/home"
                returnUrl="/property"
                onSubmit={async () => {}}
            >
                <Field name="name" label="Name" defaultValue="Home" />
                <EntryDialog
                    title="Nested action"
                    url="/property/other"
                    returnUrl="/property"
                    onSubmit={async () => {}}
                >
                    <p>Nested form</p>
                </EntryDialog>
            </EntryDialog>,
        ),
    );
    await act(async () => button("Edit home").click());
    await act(async () => button("Nested action").click());
    expect(location.pathname).toBe("/property/home");
    const cancels = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].filter((b) => b.textContent === "Cancel");
    await act(async () => cancels.at(-1)?.click());
    expect(location.pathname).toBe("/property/home");
    const input =
        document.querySelector<HTMLInputElement>('input[name="name"]');
    if (!input) throw new Error("Missing name");
    await act(async () => {
        input.value = "Changed";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        button("Close").click();
    });
    expect(location.pathname).toBe("/property/home");
    expect(document.querySelector('[role="dialog"][data-open]')).not.toBeNull();
});

it("retains the dirty dialog when Back is declined with an existing clean page guard", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await act(async () => root.render(<GuardedPage />));
    await act(async () => button("Edit home").click());
    const input =
        document.querySelector<HTMLInputElement>('input[name="name"]');
    if (!input) throw new Error("Missing name");
    await act(async () => {
        input.value = "Unsaved home";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        history.back();
        await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    });
    expect(location.pathname + location.hash).toBe("/property/home#all");
    expect(document.querySelector('[role="dialog"][data-open]')).not.toBeNull();
    expect(input.value).toBe("Unsaved home");
    confirm.mockReturnValueOnce(true);
    await act(async () => {
        const changed = new Promise((resolve) =>
            window.addEventListener("popstate", resolve, { once: true }),
        );
        button("Cancel").click();
        await changed;
    });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(location.pathname).toBe("/property");
});
