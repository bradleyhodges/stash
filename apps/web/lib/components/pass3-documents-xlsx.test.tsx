import { WorkbookSheetTabs } from "@repo/design-system/components/extend/xlsx-viewer";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ paint: vi.fn(() => true) }));
vi.mock(
    "../../../../packages/design-system/node_modules/@extend-ai/react-xlsx/dist/index.js",
    () => {
        const sheets = [{ name: "Sheet1", workbookSheetIndex: 0 }];
        const thumbnails = [
            { sheetIndex: 0, width: 80, height: 100, paint: sdk.paint },
        ];

        return {
            useXlsxViewer: () => ({
                activeSheetIndex: 0,
                setActiveSheetIndex: vi.fn(),
                sheets,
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
