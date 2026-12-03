import { useDocxDocumentImport } from "@repo/design-system/components/extend/use-docx-document-import";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type ImportOptions = Parameters<typeof useDocxDocumentImport>[0];

/** Renders the same loading and error contract used by both DOCX surfaces. */
const ImportStatus = (options: ImportOptions) => {
    const { isLoadingDocument, loadError } = useDocxDocumentImport(options);
    return (
        <output>
            {loadError ?? (isLoadingDocument ? "loading" : "ready")}
        </output>
    );
};

/** Delays completion to control the order of imports against one mutable editor. */
const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>((finish) => {
        resolve = finish;
    });
    return { resolve, promise };
};

const container = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const render = (options: ImportOptions) =>
    act(async () =>
        root.render(
            <StrictMode>
                <ImportStatus {...options} />
            </StrictMode>,
        ),
    );
const file = (name: string) => new File(["docx"], name);
const options = (
    importDocxFile: ImportOptions["editor"]["importDocxFile"],
): ImportOptions => ({
    editor: { importDocxFile, status: "" },
    file: file("first.docx"),
    url: undefined,
    name: "first.docx",
    setActivePage: vi.fn(),
    setReportedPageCount: vi.fn(),
    viewportRef: {
        current: Object.assign(document.createElement("div"), {
            scrollTo: vi.fn(),
        }),
    },
});

beforeEach(() => {
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
});

it("serializes replacements, skips superseded queued files and resets only the latest document", async () => {
    const first = deferred();
    const last = deferred();
    const importFile = vi
        .fn<ImportOptions["editor"]["importDocxFile"]>()
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(last.promise);
    const initial = options(importFile);
    await render(initial);
    const finalFile = file("final.docx");
    await render({ ...initial, file: file("skipped.docx") });
    await render({ ...initial, file: finalFile });
    expect(importFile.mock.calls).toEqual([[initial.file]]);
    await act(async () => first.resolve());
    expect(importFile.mock.calls).toEqual([[initial.file], [finalFile]]);
    expect(initial.setActivePage).not.toHaveBeenCalled();
    expect(initial.viewportRef.current?.scrollTo).not.toHaveBeenCalled();
    expect(container.textContent).toBe("loading");
    await act(async () => last.resolve());
    expect(initial.setReportedPageCount).toHaveBeenCalledTimes(2);
    expect(initial.setReportedPageCount).toHaveBeenLastCalledWith(0);
    expect(initial.setActivePage).toHaveBeenCalledExactlyOnceWith(1);
    expect(
        initial.viewportRef.current?.scrollTo,
    ).toHaveBeenCalledExactlyOnceWith({ top: 0, left: 0 });
    expect(container.textContent).toBe("ready");
});

it("discards an in-flight completion after the document closes", async () => {
    const pending = deferred();
    const initial = options(vi.fn(() => pending.promise));
    await render(initial);
    await act(async () => root.render(null));
    await act(async () => pending.resolve());
    expect(initial.setActivePage).not.toHaveBeenCalled();
    expect(initial.viewportRef.current?.scrollTo).not.toHaveBeenCalled();
});

it("reports an oversized local document before passing it to the parser", async () => {
    const initial = options(vi.fn());
    Object.defineProperty(initial.file, "size", { value: 51 * 1024 ** 2 });

    await render(initial);

    expect(initial.editor.importDocxFile).not.toHaveBeenCalled();
    expect(container.textContent).toContain("50 MiB or smaller");
});

it("reports remote and import failures, and clears the old error while the replacement loads", async () => {
    vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ ok: false, status: 403 }),
    );
    const next = deferred();
    const initial = options(
        vi
            .fn<ImportOptions["editor"]["importDocxFile"]>()
            .mockRejectedValueOnce(new Error("Corrupt archive"))
            .mockReturnValueOnce(next.promise),
    );
    await render({ ...initial, file: undefined, url: "/denied.docx" });
    expect(container.textContent).toContain("403");
    expect(initial.editor.importDocxFile).not.toHaveBeenCalled();
    await render(initial);
    expect(container.textContent).toBe("Corrupt archive");
    const replacement = { ...initial, file: file("second.docx") };
    await render(replacement);
    expect(container.textContent).toBe("loading");
    await act(async () => next.resolve());
    await render({
        ...replacement,
        editor: {
            ...initial.editor,
            status: "Failed to load file: Broken XML",
            importError: new Error("Broken XML"),
        },
    });
    expect(container.textContent).toBe("Failed to load file: Broken XML");
});
