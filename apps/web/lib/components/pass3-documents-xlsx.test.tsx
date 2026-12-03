import {
    WorkbookSheetTabs,
    XlsxViewerPreview,
    XlsxWorkbookSurface,
} from "@repo/design-system/components/extend/xlsx-viewer";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
    paint: vi.fn(() => true),
    getRowsBatchAsync: vi.fn<() => Promise<unknown>>(),
    setZoomScale: vi.fn(),
}));
vi.mock(
    "../../../../packages/design-system/node_modules/@extend-ai/react-xlsx/dist/index.js",
    () => {
        const sheets = [
            {
                name: "Sheet1",
                workbookSheetIndex: 0,
                minUsedRow: 0,
                maxUsedRow: 1199,
                minUsedCol: 0,
                maxUsedCol: 0,
                visibleRows: [0, 500, 1000],
                visibleCols: [0],
            },
        ];
        const thumbnails = [
            { sheetIndex: 0, width: 80, height: 100, paint: sdk.paint },
        ];

        return {
            useXlsxViewer: () => ({
                activeSheetIndex: 0,
                getRowsBatchAsync: sdk.getRowsBatchAsync,
                setActiveSheetIndex: vi.fn(),
                sheets,
            }),
            XlsxViewer: () => null,
            useXlsxViewerZoom: () => ({
                zoomScale: 100,
                setZoomScale: sdk.setZoomScale,
            }),
            useXlsxViewerThumbnails: () => ({ thumbnails }),
        };
    },
);
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    sdk.paint.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
        "data:image/png;base64,test",
    );
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

it("rejects a workbook above the file limit before reading its contents", async () => {
    await act(async () =>
        root.render(
            <XlsxViewerPreview isDark={false} onIsDarkChange={vi.fn()} />,
        ),
    );
    const input =
        container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("Missing workbook input");

    const read = vi.fn();
    const file = new File([], "large.xlsx");
    Object.defineProperty(file, "size", { value: 50 * 1024 * 1024 + 1 });
    Object.defineProperty(file, "arrayBuffer", { value: read });
    Object.defineProperty(input, "files", { value: [file] });

    await act(async () =>
        input.dispatchEvent(new Event("change", { bubbles: true })),
    );

    expect(read).not.toHaveBeenCalled();
    expect(container.textContent).toContain(
        "The workbook must be 50 MiB or smaller.",
    );
});
it("paints thumbnails only in the owning effect and reuses existing previews on rerender", async () => {
    await act(async () =>
        root.render(
            <StrictMode>
                <WorkbookSheetTabs workbookIdentity="book" />
            </StrictMode>,
        ),
    );
    expect(sdk.paint).toHaveBeenCalledTimes(2);
    await act(async () =>
        root.render(
            <StrictMode>
                <WorkbookSheetTabs workbookIdentity="book" />
            </StrictMode>,
        ),
    );
    expect(sdk.paint).toHaveBeenCalledTimes(2);
    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledTimes(2);
});

it("stops reading worksheet batches when the searched workbook closes", async () => {
    let complete!: (rows: unknown) => void;
    sdk.getRowsBatchAsync.mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                complete = resolve;
            }),
    );
    await act(async () =>
        root.render(
            <XlsxWorkbookSurface
                isDark={false}
                onIsDarkChange={vi.fn()}
                onUploadClick={vi.fn()}
                renderTableHeaderMenu={() => null}
                showNightRenderToggle={false}
                workbookIdentity="old"
            />,
        ),
    );
    const search = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Search workbook"]',
    );
    if (!search) throw new Error("Missing workbook search");
    await act(async () => search.click());
    const query = document.querySelector<HTMLInputElement>(
        'input[placeholder="Search workbook"]',
    );
    if (!query) throw new Error("Missing workbook search input");

    // Enter starts the search immediately, without waiting for the typing debounce.
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(query, "old");
        query.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
        query.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        ),
    );
    expect(sdk.getRowsBatchAsync).toHaveBeenCalledExactlyOnceWith(0, 0, 500);
    await act(async () => root.render(null));
    await act(async () => complete([]));
    expect(sdk.getRowsBatchAsync).toHaveBeenCalledOnce();
});
