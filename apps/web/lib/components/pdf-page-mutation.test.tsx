import {
    PdfDocumentOwnershipProvider,
    usePdfDocumentOwnership,
} from "@repo/design-system/components/extend/pdf-document-ownership";
import { mutatePdfPages } from "@repo/design-system/components/extend/pdf-page-mutation";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Delays an individual native engine reply independently of the document lifetime. */
const pending = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (reason: Error) => void;
    const promise = new Promise<T>((success, failure) => {
        resolve = success;
        reject = failure;
    });
    return { promise, resolve, reject };
};

/** Mirrors the confirmation callback capturing its original editor, including after dialog dismissal. */
const Confirm = ({ start }: { start: (isCurrent: () => boolean) => void }) => {
    const isCurrent = usePdfDocumentOwnership();
    return (
        <button type="button" onClick={() => start(isCurrent)}>
            Confirm
        </button>
    );
};

const container = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const render = (
    key: string | undefined,
    start?: (isCurrent: () => boolean) => void,
) =>
    act(async () =>
        root.render(
            <StrictMode>
                <PdfDocumentOwnershipProvider sourceKey={key}>
                    {start && <Confirm start={start} />}
                </PdfDocumentOwnershipProvider>
            </StrictMode>,
        ),
    );
const click = () => act(async () => container.querySelector("button")?.click());

beforeEach(() => {
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
});

it("finishes confirmed page deletions in descending order after closing their confirmation", async () => {
    const first = pending<void>();
    const saved = new ArrayBuffer(2);
    const events: string[] = [];
    const replace = vi.fn();
    let operation: Promise<void> | undefined;
    await render("original", (isCurrent) => {
        operation = mutatePdfPages({
            isCurrent,
            pages: [3, 1],
            commit: async () => {
                events.push("commit");
            },
            mutate: async (page) => {
                events.push(`page ${page}`);
                if (page === 3) await first.promise;
            },
            save: async () => {
                events.push("save");
                return saved;
            },
            replace,
        });
    });
    await click();
    await render("original");
    expect(events).toEqual(["commit", "page 3"]);
    first.resolve();
    await operation;
    expect(events).toEqual(["commit", "page 3", "page 1", "save"]);
    expect(replace).toHaveBeenCalledExactlyOnceWith(saved);
});

it.each(["resolve", "reject"] as const)(
    "stops flattening a replaced source on a late page %s",
    async (outcome) => {
        const page = pending<void>();
        const mutate = vi.fn(() => page.promise);
        const save = vi.fn();
        const replace = vi.fn();
        let operation: Promise<void> | undefined;
        await render("old", (isCurrent) => {
            operation = mutatePdfPages({
                isCurrent,
                pages: [0, 1, 2],
                mutate,
                save,
                replace,
            });
        });
        await click();
        await render("replacement");
        // Opening the original source again creates a new ownership interval.
        await render("old");
        if (outcome === "reject") page.reject(new Error("Document closed"));
        else page.resolve();
        await operation;
        expect(mutate).toHaveBeenCalledExactlyOnceWith(0);
        expect(save).not.toHaveBeenCalled();
        expect(replace).not.toHaveBeenCalled();
    },
);

it("discards a late save after closing the editor", async () => {
    const saved = pending<ArrayBuffer>();
    const save = vi.fn(() => saved.promise);
    const replace = vi.fn();
    let operation: Promise<void> | undefined;
    await render("document", (isCurrent) => {
        operation = mutatePdfPages({
            isCurrent,
            pages: [0],
            mutate: async () => {},
            save,
            replace,
        });
    });
    await click();
    expect(save).toHaveBeenCalledOnce();
    await act(async () => root.render(null));
    saved.resolve(new ArrayBuffer(1));
    await operation;
    expect(replace).not.toHaveBeenCalled();
});

it("propagates active engine failures without saving or replacing the source", async () => {
    const failure = new Error("Could not remove page");
    const save = vi.fn();
    const replace = vi.fn();
    await expect(
        mutatePdfPages({
            isCurrent: () => true,
            pages: [4, 1],
            mutate: vi.fn().mockRejectedValue(failure),
            save,
            replace,
        }),
    ).rejects.toBe(failure);
    expect(save).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});
