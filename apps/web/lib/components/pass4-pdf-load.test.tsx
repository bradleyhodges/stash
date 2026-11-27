import { startPdfViewerDocumentLoad } from "@repo/design-system/components/extend/pdf-viewer-document-load";
import { usePdfPageChange } from "@repo/design-system/components/extend/use-pdf-page-change";
import { usePdfThumbnailSelection } from "@repo/design-system/components/extend/use-pdf-thumbnail-selection";
import { act, StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const PageObserver = ({
    id,
    page,
    onChange,
}: {
    id: string;
    page: number;
    onChange: (page: number) => boolean;
}) => {
    const [, setPageSummary] = useState({ page: 0 });
    usePdfPageChange(id, page, (currentPage) => {
        // The parent creates a new object and a new callback when it handles a notification.
        if (onChange(currentPage)) setPageSummary({ page: currentPage });
    });
    return null;
};

const ThumbnailViewer = ({
    id,
    page,
    scroll,
}: {
    id: string;
    page: number;
    scroll: (page: number) => void;
}) => {
    const selection = usePdfThumbnailSelection(id, page, 6, scroll);
    return (
        <>
            <output>{[...selection.selectedPageIndexes].join(",")}</output>
            <button
                type="button"
                onClick={() => selection.selectThumbnailPage(4, "range")}
            >
                Range
            </button>
            <button
                type="button"
                onClick={() => selection.selectThumbnailPage(2, "toggle")}
            >
                Toggle
            </button>
        </>
    );
};

it("preserves thumbnail ranges across their own navigation and resets on ordinary scrolling and replacement", async () => {
    const scroll = vi.fn();
    const container = document.createElement("div");
    const root = createRoot(container);
    const render = (id: string, page: number) =>
        act(async () =>
            root.render(
                <StrictMode>
                    <ThumbnailViewer
                        key={id}
                        id={id}
                        page={page}
                        scroll={scroll}
                    />
                </StrictMode>,
            ),
        );
    const selected = () => container.querySelector("output")?.textContent;
    try {
        await render("first", 1);
        expect(selected()).toBe("0");
        await act(async () => container.querySelectorAll("button")[0].click());
        expect(scroll).toHaveBeenLastCalledWith(4);
        await render("first", 4);
        expect(selected()).toBe("0,1,2,3");
        await act(async () => container.querySelectorAll("button")[1].click());
        await render("first", 2);
        expect(selected()).toBe("0,2,3");
        await render("first", 3);
        expect(selected()).toBe("2");
        await render("replacement", 1);
        expect(selected()).toBe("0");
    } finally {
        await act(async () => root.unmount());
    }
});

it("reports each document and page once while using the latest inline parent callback", async () => {
    const report = vi.fn();
    const root = createRoot(document.createElement("div"));
    const render = (id: string, page: number, version: number) =>
        act(async () =>
            root.render(
                <StrictMode>
                    <PageObserver
                        id={id}
                        page={page}
                        onChange={(value) => {
                            report(version, value);
                            return report.mock.calls.length < 5;
                        }}
                    />
                </StrictMode>,
            ),
        );

    try {
        await render("first", 1, 1);
        await render("first", 1, 2);
        await render("first", 2, 2);
        await render("second", 2, 3);
        expect(report.mock.calls).toEqual([
            [1, 1],
            [2, 2],
            [3, 2],
        ]);
    } finally {
        await act(async () => root.unmount());
    }
});

function deferred<T>() {
    let success: ((value: T) => void) | undefined;
    let failure: (() => void) | undefined;

    return {
        wait: vi.fn((onSuccess: (value: T) => void, onError: () => void) => {
            success = onSuccess;
            failure = onError;
        }),
        resolve(value: T) {
            if (!success) throw new Error("No success subscriber");
            success(value);
        },
        reject() {
            if (!failure) throw new Error("No error subscriber");
            failure();
        },
    };
}

interface OpenResponse {
    documentId: string;
    task: ReturnType<typeof deferred<{ pageCount: number }>>;
}

function fixture(previous: string[] = [], numberOfLoads = 1) {
    const documents = new Set(previous);
    const opens = Array.from({ length: numberOfLoads }, () =>
        deferred<OpenResponse>(),
    );
    let nextLoad = 0;
    const manager = {
        getOpenDocuments: () => [...documents].map((id) => ({ id })),
        openDocumentUrl: vi.fn(
            (_options: { url: string; mode: "full-fetch" | "auto" }) => {
                const open = opens[nextLoad++];
                if (!open) throw new Error("Unexpected document open");

                return open;
            },
        ),
        closeDocument: vi.fn((id: string) => {
            documents.delete(id);

            return {
                wait: (
                    success: (value: undefined) => void,
                    _error: () => void,
                ) => success(undefined),
            };
        }),
    };
    function respond(index: number, id: string) {
        const task = deferred<{ pageCount: number }>();
        documents.add(id);
        const open = opens[index];
        if (!open) throw new Error("Missing document open");
        open.resolve({ documentId: id, task });

        return task;
    }
    const loaded = vi.fn<(count: number) => void>();
    const error = vi.fn<() => void>();
    const start = (url = "https://example.test/document.pdf") =>
        startPdfViewerDocumentLoad({
            documentManager: manager,
            pdfFile: url,
            onLoaded: loaded,
            onError: error,
        });

    return { manager, opens, respond, documents, loaded, error, start };
}

it.each([
    ["https://example.test/document.pdf", "auto"],
    ["blob:local-document", "full-fetch"],
] as const)(
    "loads %s and closes previous documents only after the current document is ready",
    (url, mode) => {
        const f = fixture(["previous-one", "previous-two"]);
        const close = f.start(url);
        expect(f.manager.openDocumentUrl).toHaveBeenCalledExactlyOnceWith({
            url,
            mode,
        });
        const task = f.respond(0, "current");
        expect(f.manager.closeDocument).not.toHaveBeenCalled();
        expect(f.loaded).not.toHaveBeenCalled();
        task.resolve({ pageCount: 7 });
        expect(f.loaded).toHaveBeenCalledExactlyOnceWith(7);
        expect(f.manager.closeDocument.mock.calls).toEqual([
            ["previous-one"],
            ["previous-two"],
        ]);
        expect([...f.documents]).toEqual(["current"]);
        expect(f.error).not.toHaveBeenCalled();
        close();
        expect(f.manager.closeDocument).toHaveBeenLastCalledWith("current");
    },
);

it("closes a late-owned document when cancelled before the open response", () => {
    const f = fixture(["previous"]);
    const close = f.start();
    close();
    expect(f.manager.closeDocument).not.toHaveBeenCalled();
    const task = f.respond(0, "late-owned");
    expect(f.manager.closeDocument.mock.calls).toEqual([["late-owned"]]);
    expect(task.wait).not.toHaveBeenCalled();
    expect([...f.documents]).toEqual(["previous"]);
    expect(f.loaded).not.toHaveBeenCalled();
    expect(f.error).not.toHaveBeenCalled();
});

it("ignores a stale open error after cancellation", () => {
    const f = fixture(["previous"]);
    f.start()();
    f.opens[0]?.reject();
    expect(f.error).not.toHaveBeenCalled();
    expect(f.loaded).not.toHaveBeenCalled();
    expect(f.manager.closeDocument).not.toHaveBeenCalled();
});

it.each(["success", "error"] as const)(
    "ignores stale task %s after cancellation and closes only its own document",
    (outcome) => {
        const f = fixture(["previous"]);
        const close = f.start();
        const task = f.respond(0, "owned");
        close();
        if (outcome === "success") task.resolve({ pageCount: 20 });
        else task.reject();
        expect(f.manager.closeDocument).toHaveBeenCalled();
        expect(
            f.manager.closeDocument.mock.calls.every(([id]) => id === "owned"),
        ).toBe(true);
        expect([...f.documents]).toEqual(["previous"]);
        expect(f.loaded).not.toHaveBeenCalled();
        expect(f.error).not.toHaveBeenCalled();
    },
);

it.each(["open", "task"] as const)(
    "reports active %s failures without closing the previous document",
    (stage) => {
        const f = fixture(["previous"]);
        const close = f.start();
        if (stage === "open") f.opens[0]?.reject();
        else f.respond(0, "failed-current").reject();
        expect(f.error).toHaveBeenCalledOnce();
        expect(f.loaded).not.toHaveBeenCalled();
        expect(f.manager.closeDocument).not.toHaveBeenCalled();
        expect(f.documents.has("previous")).toBe(true);
        close();
    },
);

it.each(["before-open", "after-open"] as const)(
    "keeps the new session document when an old %s session completes later",
    (stage) => {
        const f = fixture([], 2);
        const oldLoaded = vi.fn<(count: number) => void>();
        const oldError = vi.fn<() => void>();
        const closeOld = startPdfViewerDocumentLoad({
            documentManager: f.manager,
            pdfFile: "https://example.test/old.pdf",
            onLoaded: oldLoaded,
            onError: oldError,
        });
        const oldTask =
            stage === "after-open" ? f.respond(0, "old-document") : undefined;
        closeOld();
        const closeNew = f.start("https://example.test/new.pdf");
        f.respond(1, "new-document").resolve({ pageCount: 3 });
        const oldCompletion = oldTask ?? f.respond(0, "old-document");
        if (stage === "after-open") oldCompletion.resolve({ pageCount: 99 });
        expect(f.loaded).toHaveBeenCalledExactlyOnceWith(3);
        expect(oldLoaded).not.toHaveBeenCalled();
        expect(oldError).not.toHaveBeenCalled();
        expect([...f.documents]).toEqual(["new-document"]);
        expect(
            f.manager.closeDocument.mock.calls.every(
                ([id]) => id === "old-document",
            ),
        ).toBe(true);
        closeNew();
        expect(f.manager.closeDocument).toHaveBeenLastCalledWith(
            "new-document",
        );
    },
);

it("publishes only the current session's document identity before exposing its pages", () => {
    const f = fixture([], 2);
    const opened = vi.fn();
    const first = startPdfViewerDocumentLoad({
        documentManager: f.manager,
        pdfFile: "first.pdf",
        onOpened: opened,
        onLoaded: f.loaded,
        onError: f.error,
    });
    first();
    const second = startPdfViewerDocumentLoad({
        documentManager: f.manager,
        pdfFile: "second.pdf",
        onOpened: opened,
        onLoaded: f.loaded,
        onError: f.error,
    });
    f.respond(0, "obsolete");
    expect(opened).not.toHaveBeenCalled();
    f.respond(1, "current");
    expect(opened.mock.calls).toEqual([["current"]]);
    second();
});
