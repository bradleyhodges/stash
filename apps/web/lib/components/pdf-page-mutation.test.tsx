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
const openCopy = async () => "disposable-copy";
const closeCopy = async () => {};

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
            openCopy: async () => {
                events.push("open");
                return openCopy();
            },
            closeCopy: async () => {
                events.push("close");
            },
            mutate: async (copy, page) => {
                expect(copy).toBe("disposable-copy");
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
    expect(events).toEqual(["open", "page 3"]);
    first.resolve();
    await operation;
    expect(events).toEqual(["open", "page 3", "page 1", "save", "close"]);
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
                openCopy,
                closeCopy,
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
        expect(mutate).toHaveBeenCalledExactlyOnceWith("disposable-copy", 0);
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
            openCopy,
            closeCopy,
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

it("discards a partially changed copy without saving or replacing the source", async () => {
    const failure = new Error("Could not remove page");
    const save = vi.fn();
    const replace = vi.fn();
    const release = vi.fn(closeCopy);
    const mutate = vi
        .fn()
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(failure);
    await expect(
        mutatePdfPages({
            isCurrent: () => true,
            pages: [4, 1],
            openCopy,
            closeCopy: release,
            mutate,
            save,
            replace,
        }),
    ).rejects.toBe(failure);
    expect(save).not.toHaveBeenCalled();
    expect(mutate).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledExactlyOnceWith("disposable-copy");
    expect(replace).not.toHaveBeenCalled();
});
