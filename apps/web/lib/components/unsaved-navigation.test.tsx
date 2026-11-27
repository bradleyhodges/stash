import { act, StrictMode, Suspense, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    type MockInstance,
    vi,
} from "vitest";

import { EntryDialog } from "../../app/components/wealth/forms/entry-dialog";
import { Field } from "../../app/components/wealth/forms/field";
import { writeLocation } from "../navigation/location";
import { useUnsavedBudget } from "../wealth/use-unsaved-budget";
import { useUnsavedChanges } from "../wealth/use-unsaved-changes";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" } },
}));

let root: Root;
let container: HTMLDivElement;
let navigation: EventTarget;
let confirm: MockInstance<Window["confirm"]>;

function Participant({
    dirty,
    active = true,
}: {
    dirty: boolean;
    active?: boolean;
}) {
    useUnsavedChanges(() => dirty, active);

    return null;
}

function Budget({
    dirty,
    onDiscard,
    saving = false,
}: {
    dirty: boolean;
    onDiscard?: () => void;
    saving?: boolean;
}) {
    useUnsavedBudget(dirty, onDiscard, saving);

    return null;
}

function navigate(
    path: string,
    options: {
        cancelable?: boolean;
        sameDocument?: boolean;
        type?: string;
    } = {},
) {
    const event = new Event("navigate", {
        cancelable: options.cancelable ?? true,
    });
    Object.assign(event, {
        destination: {
            url: new URL(path, location.href).href,
            sameDocument: options.sameDocument ?? true,
        },
        navigationType: options.type ?? "traverse",
        downloadRequest: null,
    });
    navigation.dispatchEvent(event);

    return event;
}

function unload() {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);

    return event;
}

function clickLink(
    path = "/income",
    options: MouseEventInit = {},
    attributes: Record<string, string> = {},
) {
    const anchor = document.createElement("a");
    anchor.href = path;
    for (const [key, value] of Object.entries(attributes))
        anchor.setAttribute(key, value);
    container.append(anchor);
    const routed = vi.fn((event: Event) => event.preventDefault());
    anchor.addEventListener("click", routed);
    anchor.dispatchEvent(
        new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            ...options,
        }),
    );
    anchor.remove();

    return routed;
}

function button(text: string) {
    const found = Array.from(
        document.querySelectorAll<HTMLButtonElement>("button"),
    ).find((node) => node.textContent === text);
    if (!found) throw new Error(`Missing ${text}`);

    return found;
}

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    history.replaceState({ __NA: true, tree: "budget" }, "", "/budget");
    navigation = new EventTarget();
    Object.defineProperty(window, "navigation", {
        configurable: true,
        value: navigation,
    });
    confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

const Draft = ({
    dirty,
    suspend,
}: {
    dirty: boolean;
    suspend?: () => never;
}) => {
    useUnsavedChanges(() => dirty);
    suspend?.();

    return <span>Committed draft</span>;
};

const SilentParticipant = ({ isDirty }: { isDirty: () => boolean }) => {
    useUnsavedChanges(isDirty);

    return null;
};

describe("shared unsaved navigation", () => {
    it("keeps protecting the committed draft while a new render is suspended", async () => {
        const pending = new Promise<never>(() => {});
        const suspend = vi.fn((): never => {
            throw pending;
        });
        await act(async () =>
            root.render(
                <Suspense>
                    <Draft dirty />
                </Suspense>,
            ),
        );
        await act(async () => {
            startTransition(() =>
                root.render(
                    <Suspense>
                        <Draft dirty={false} suspend={suspend} />
                    </Suspense>,
                ),
            );
        });

        expect(suspend).toHaveBeenCalled();
        expect(container.textContent).toBe("Committed draft");
        expect(unload().defaultPrevented).toBe(true);
    });

    it("blocks tab switches, links, route changes and reloads during a save without offering discard", async () => {
        history.replaceState({}, "", "/budget#items");
        const discard = vi.fn();
        const notify = vi.spyOn(toast, "info").mockReturnValue("saving");
        confirm.mockReturnValue(true);
        await act(async () =>
            root.render(<Budget dirty saving onDiscard={discard} />),
        );
        await act(async () => writeLocation("/budget#overview"));
        expect(location.hash).toBe("#items");
        await act(async () => writeLocation("/accounts"));
        expect(location.pathname).toBe("/budget");
        expect(clickLink("/budget#overview")).not.toHaveBeenCalled();
        expect(clickLink("/accounts")).not.toHaveBeenCalled();
        expect(clickLink("https://example.com/")).not.toHaveBeenCalled();
        expect(navigate("/budget#overview").defaultPrevented).toBe(true);
        expect(navigate("/accounts").defaultPrevented).toBe(true);
        expect(
            navigate("/budget#items", { type: "reload", sameDocument: false })
                .defaultPrevented,
        ).toBe(true);
        expect(
            navigate("https://example.com/", {
                cancelable: false,
                sameDocument: false,
            }).defaultPrevented,
        ).toBe(false);
        expect(unload().defaultPrevented).toBe(true);
        expect(discard).not.toHaveBeenCalled();
        expect(confirm).not.toHaveBeenCalled();
        expect(notify).toHaveBeenCalledWith(
            "Your budget is still saving. Please wait before leaving.",
            { id: "budget-saving-navigation" },
        );
        await act(async () =>
            root.render(<Budget dirty onDiscard={discard} />),
        );
        await act(async () => writeLocation("/budget#overview"));
        expect(location.hash).toBe("#overview");
        expect(discard).toHaveBeenCalledOnce();
        expect(confirm).toHaveBeenCalledOnce();
    });

    it("blocks clean saves and restores legacy navigation before the router sees it", async () => {
        Object.defineProperty(window, "navigation", {
            configurable: true,
            value: undefined,
        });
        history.replaceState({ tree: "budget" }, "", "/budget#items");
        vi.spyOn(toast, "info").mockReturnValue("saving");
        const discard = vi.fn();
        await act(async () =>
            root.render(<Budget dirty={false} saving onDiscard={discard} />),
        );
        const router = vi.fn();
        window.addEventListener("popstate", router);
        try {
            for (const destination of ["/budget#overview", "/accounts"]) {
                history.replaceState({}, "", destination);
                window.dispatchEvent(new PopStateEvent("popstate"));
                expect(location.pathname + location.hash).toBe("/budget#items");
                expect(history.state).toEqual({ tree: "budget" });
            }
            expect(router).not.toHaveBeenCalled();
            expect(discard).not.toHaveBeenCalled();
            expect(confirm).not.toHaveBeenCalled();
            expect(unload().defaultPrevented).toBe(true);
        } finally {
            window.removeEventListener("popstate", router);
        }
    });

    it("blocks switching to Overview until the unsaved budget is discarded", async () => {
        history.replaceState({}, "", "/budget#items");
        const discard = vi.fn();
        await act(async () =>
            root.render(<Budget dirty onDiscard={discard} />),
        );
        await act(async () => writeLocation("/budget#overview"));
        expect(location.hash).toBe("#items");
        expect(discard).not.toHaveBeenCalled();
        expect(confirm).toHaveBeenCalledWith(
            "Discard your unsaved budget changes and switch tabs?",
        );
        confirm.mockReturnValue(true);
        await act(async () => writeLocation("/budget#overview"));
        expect(location.hash).toBe("#overview");
        expect(discard).toHaveBeenCalledOnce();
        expect(
            navigate("/budget#overview", { type: "push" }).defaultPrevented,
        ).toBe(false);
        expect(confirm).toHaveBeenCalledTimes(2);
    });

    it("guards browser tab traversal and allows clean tab changes without confirmation", async () => {
        history.replaceState({}, "", "/budget#items");
        const discard = vi.fn();
        await act(async () =>
            root.render(<Budget dirty onDiscard={discard} />),
        );
        expect(navigate("/budget#overview").defaultPrevented).toBe(true);
        expect(discard).not.toHaveBeenCalled();
        confirm.mockReturnValue(true);
        expect(navigate("/budget").defaultPrevented).toBe(false);
        expect(discard).toHaveBeenCalledOnce();
        await act(async () =>
            root.render(<Budget dirty={false} onDiscard={discard} />),
        );
        confirm.mockClear();
        await act(async () => writeLocation("/budget#overview"));
        expect(location.hash).toBe("#overview");
        expect(confirm).not.toHaveBeenCalled();
    });

    it("restores the Budget items tab when legacy browser traversal is rejected", async () => {
        Object.defineProperty(window, "navigation", {
            configurable: true,
            value: undefined,
        });
        history.replaceState({}, "", "/budget#items");
        const discard = vi.fn();
        await act(async () =>
            root.render(<Budget dirty onDiscard={discard} />),
        );
        history.replaceState({}, "", "/budget#overview");
        await act(async () =>
            window.dispatchEvent(new PopStateEvent("popstate")),
        );
        expect(location.hash).toBe("#items");
        expect(discard).not.toHaveBeenCalled();
        confirm.mockReturnValue(true);
        history.replaceState({}, "", "/budget#overview");
        await act(async () =>
            window.dispatchEvent(new PopStateEvent("popstate")),
        );
        expect(location.hash).toBe("#overview");
        expect(discard).toHaveBeenCalledOnce();
    });
    it("confirms once across page and nested participants before a link reaches the router", async () => {
        await act(async () =>
            root.render(
                <>
                    <Budget dirty />
                    <Participant dirty />
                    <Participant dirty />
                </>,
            ),
        );
        expect(clickLink()).not.toHaveBeenCalled();
        expect(confirm).toHaveBeenCalledTimes(1);
        confirm.mockReturnValue(true);
        expect(clickLink()).toHaveBeenCalledTimes(1);
        expect(navigate("/income", { type: "push" }).defaultPrevented).toBe(
            false,
        );
        expect(confirm).toHaveBeenCalledTimes(2);
        navigation.dispatchEvent(new Event("navigatesuccess"));
        confirm.mockReturnValue(false);
        expect(navigate("/accounts").defaultPrevented).toBe(true);
        expect(confirm).toHaveBeenCalledTimes(3);
    });

    it("evaluates clean and reverted participants without stale dirty state", async () => {
        await act(async () => root.render(<Participant dirty={false} />));
        expect(navigate("/accounts").defaultPrevented).toBe(false);
        expect(unload().defaultPrevented).toBe(false);
        await act(async () => root.render(<Participant dirty />));
        expect(unload().defaultPrevented).toBe(true);
        expect(navigate("/accounts").defaultPrevented).toBe(true);
        await act(async () => root.render(<Participant dirty={false} />));
        expect(navigate("/accounts").defaultPrevented).toBe(false);
        expect(unload().defaultPrevented).toBe(false);
        expect(confirm).toHaveBeenCalledTimes(1);
    });

    it("checks silent changes on unload without an input event or React render", async () => {
        let dirty = false;
        await act(async () =>
            root.render(<SilentParticipant isDirty={() => dirty} />),
        );
        expect(unload().defaultPrevented).toBe(false);
        dirty = true;
        expect(unload().defaultPrevented).toBe(true);
        dirty = false;
        expect(unload().defaultPrevented).toBe(false);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("guards nested form edits before Apply and unregisters on Cancel", async () => {
        await act(async () =>
            root.render(
                <>
                    <Budget dirty={false} />
                    <EntryDialog title="Edit budget item" onSubmit={vi.fn()}>
                        <EntryDialog title="Edit matching" onSubmit={vi.fn()}>
                            <Field
                                label="Rule name"
                                name="matchingName"
                                defaultValue="Electricity"
                            />
                        </EntryDialog>
                    </EntryDialog>
                </>,
            ),
        );
        await act(async () => button("Edit budget item").click());
        await act(async () => button("Edit matching").click());
        const input = document.querySelector<HTMLInputElement>(
            'input[name="matchingName"]',
        );
        if (!input) throw new Error("Missing matching input");
        await act(async () => {
            input.value = "Updated electricity";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(navigate("/accounts").defaultPrevented).toBe(true);
        expect(unload().defaultPrevented).toBe(true);
        expect(confirm).toHaveBeenCalledTimes(1);
        const matching = Array.from(
            document.querySelectorAll<HTMLElement>('[role="dialog"]'),
        ).find((node) => node.textContent?.includes("Rule name"));
        const cancel = Array.from(
            matching?.querySelectorAll<HTMLButtonElement>("button") ?? [],
        ).find((node) => node.textContent === "Cancel");
        if (!cancel) throw new Error("Missing nested Cancel");
        confirm.mockReturnValueOnce(true);
        await act(async () => cancel.click());
        expect(navigate("/accounts").defaultPrevented).toBe(false);
        expect(unload().defaultPrevented).toBe(false);
        expect(confirm).toHaveBeenCalledTimes(2);
    });

    it("observes uncontrolled edits and reverts without requiring a React render", async () => {
        await act(async () =>
            root.render(
                <EntryDialog title="Edit item" onSubmit={vi.fn()}>
                    <Field label="Name" name="name" defaultValue="Internet" />
                </EntryDialog>,
            ),
        );
        await act(async () => button("Edit item").click());
        const input =
            document.querySelector<HTMLInputElement>('input[name="name"]');
        if (!input) throw new Error("Missing name");
        input.value = "New name";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        expect(unload().defaultPrevented).toBe(true);
        input.value = "Internet";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        expect(unload().defaultPrevented).toBe(false);
        expect(navigate("/accounts").defaultPrevented).toBe(false);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("does not double-confirm a document exit and resets approval after failed navigation", async () => {
        await act(async () => root.render(<Participant dirty />));
        confirm.mockReturnValue(true);
        expect(clickLink("https://example.com/")).toHaveBeenCalled();
        expect(
            navigate("https://example.com/", {
                type: "push",
                sameDocument: false,
            }).defaultPrevented,
        ).toBe(false);
        expect(unload().defaultPrevented).toBe(false);
        expect(confirm).toHaveBeenCalledTimes(1);
        navigation.dispatchEvent(new Event("navigateerror"));
        expect(unload().defaultPrevented).toBe(true);
        confirm.mockReturnValue(false);
        expect(navigate("/accounts").defaultPrevented).toBe(true);
    });

    it("carries approval for a current-address POST through the browser unload", async () => {
        await act(async () => root.render(<Participant dirty />));
        confirm.mockReturnValue(true);
        const form = document.createElement("form");
        form.action = location.href;
        form.method = "post";
        form.dataset.documentNavigation = "";
        container.append(form);

        const submit = new SubmitEvent("submit", {
            bubbles: true,
            cancelable: true,
        });
        expect(form.dispatchEvent(submit)).toBe(true);
        expect(
            navigate(form.action, { type: "push", sameDocument: false })
                .defaultPrevented,
        ).toBe(false);
        expect(unload().defaultPrevented).toBe(false);
        expect(confirm).toHaveBeenCalledOnce();
    });

    it("uses beforeunload for uncancelable document traversals and protects reloads", async () => {
        await act(async () => root.render(<Participant dirty />));
        expect(
            navigate("https://example.com/", {
                cancelable: false,
                sameDocument: false,
            }).defaultPrevented,
        ).toBe(false);
        expect(confirm).not.toHaveBeenCalled();
        expect(unload().defaultPrevented).toBe(true);
        expect(
            navigate("/budget", { type: "reload", sameDocument: false })
                .defaultPrevented,
        ).toBe(true);
        expect(confirm).toHaveBeenCalledTimes(1);
    });

    it("leaves hashes, downloads, new tabs and modified clicks alone", async () => {
        await act(async () => root.render(<Participant dirty />));
        expect(clickLink("/budget#bill")).toHaveBeenCalled();
        expect(clickLink("/download", {}, { download: "" })).toHaveBeenCalled();
        expect(
            clickLink("/income", {}, { target: "_blank" }),
        ).toHaveBeenCalled();
        expect(clickLink("/income", { ctrlKey: true })).toHaveBeenCalled();
        expect(
            navigate("/budget#bill", { type: "push" }).defaultPrevented,
        ).toBe(false);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("cleans up the shared listeners without mutating browser history", async () => {
        const push = vi.spyOn(history, "pushState");
        const back = vi.spyOn(history, "back");
        const forward = vi.spyOn(history, "forward");
        await act(async () =>
            root.render(
                <StrictMode>
                    <Participant dirty />
                    <Participant dirty />
                </StrictMode>,
            ),
        );
        await act(async () => root.render(null));
        expect(navigate("/accounts").defaultPrevented).toBe(false);
        expect(unload().defaultPrevented).toBe(false);
        expect(clickLink()).toHaveBeenCalled();
        expect(confirm).not.toHaveBeenCalled();
        expect(push).not.toHaveBeenCalled();
        expect(back).not.toHaveBeenCalled();
        expect(forward).not.toHaveBeenCalled();
    });

    it("restores legacy Back synchronously only when canceled and permits a later accepted exit", async () => {
        Object.defineProperty(window, "navigation", {
            configurable: true,
            value: undefined,
        });
        const savedState = history.state;
        const push = vi.spyOn(history, "pushState");
        const back = vi.spyOn(history, "back");
        await act(async () =>
            root.render(
                <>
                    <Participant dirty />
                    <Participant dirty />
                </>,
            ),
        );
        expect(push).not.toHaveBeenCalled();
        const router = vi.fn();
        window.addEventListener("popstate", router);
        try {
            history.replaceState(
                { __NA: true, tree: "accounts" },
                "",
                "/accounts",
            );
            window.dispatchEvent(
                new PopStateEvent("popstate", { state: history.state }),
            );
            expect(location.pathname).toBe("/budget");
            expect(history.state).toEqual(savedState);
            expect(router).not.toHaveBeenCalled();
            expect(confirm).toHaveBeenCalledTimes(1);
            confirm.mockReturnValue(true);
            history.replaceState(
                { __NA: true, tree: "accounts" },
                "",
                "/accounts",
            );
            window.dispatchEvent(
                new PopStateEvent("popstate", { state: history.state }),
            );
            expect(location.pathname).toBe("/accounts");
            expect(router).toHaveBeenCalledTimes(1);
            await act(async () => root.render(null));
            expect(push).toHaveBeenCalledTimes(1);
            expect(back).not.toHaveBeenCalled();
        } finally {
            window.removeEventListener("popstate", router);
        }
    });

    it("does not leave legacy document exits approved after a client router consumes a link", async () => {
        Object.defineProperty(window, "navigation", {
            configurable: true,
            value: undefined,
        });
        await act(async () => root.render(<Participant dirty />));
        confirm.mockReturnValue(true);
        expect(clickLink()).toHaveBeenCalled();
        await Promise.resolve();
        expect(unload().defaultPrevented).toBe(true);
        expect(confirm).toHaveBeenCalledTimes(1);
    });
});
