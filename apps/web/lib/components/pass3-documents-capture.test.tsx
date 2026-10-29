import { PdfEditorCaptureDialog } from "@repo/design-system/components/extend/pdf-editor-dialogs";
import { act, type ReactNode, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const capture = vi.hoisted(() => ({
    handler: undefined as
        | undefined
        | ((event: {
              pageIndex: number;
              blob: Blob;
              imageType: string;
          }) => void),
    onCapture: vi.fn(),
    unsubscribe: vi.fn(),
}));
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/plugin-capture/dist/react/index.js",
    () => ({
        useCapture: () => ({
            provides: {
                onCaptureArea: (handler: typeof capture.handler) => {
                    capture.handler = handler;

                    return capture.unsubscribe;
                },
            },
        }),
    }),
);
vi.mock("@repo/design-system/components/extend/pdf-editor-shared", () => ({
    usePdfEditor: () => ({
        fileName: "test.pdf",
        notify: vi.fn(),
        onCapture: capture.onCapture,
    }),
    formatBytes: () => "1 KB",
    CopyGlyph: () => null,
    DownloadGlyph: () => null,
    PDF_EDITOR_SIGNATURE_FONTS: [],
}));
vi.mock("@repo/design-system/components/ui/scroll-area", () => ({
    ScrollArea: ({ children }: { children?: ReactNode }) => (
        <div>{children}</div>
    ),
}));
vi.mock("@repo/design-system/hooks/use-browser-capability", () => ({
    useBrowserCapability: () => false,
}));
vi.mock("@repo/design-system/components/ui/dialog", () => {
    const Panel = ({ children }: { children?: ReactNode }) => (
        <div>{children}</div>
    );

    return {
        Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
            open ? <div>{children}</div> : null,
        DialogContent: Panel,
        DialogHeader: Panel,
        DialogTitle: Panel,
        DialogDescription: Panel,
        DialogFooter: Panel,
    };
});
let root: Root;
let container: HTMLDivElement;
const revoke = vi.fn();
let sequence = 0;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    capture.onCapture.mockReset();
    revoke.mockReset();
    sequence = 0;
    vi.stubGlobal(
        "URL",
        Object.assign(class extends URL {}, {
            createObjectURL: () => `blob:capture-${sequence++}`,
            revokeObjectURL: revoke,
        }),
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});
it("releases every captured image even when two SDK events arrive in the same React batch", async () => {
    await act(async () =>
        root.render(
            <StrictMode>
                <PdfEditorCaptureDialog documentId="doc" />
            </StrictMode>,
        ),
    );
    await act(async () => {
        capture.handler?.({
            pageIndex: 0,
            blob: new Blob(["first"]),
            imageType: "image/png",
        });
        capture.handler?.({
            pageIndex: 1,
            blob: new Blob(["second"]),
            imageType: "image/png",
        });
    });
    expect(capture.onCapture).toHaveBeenCalledTimes(2);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
        "blob:capture-1",
    );
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:capture-0");
    await act(async () => root.unmount());
    expect(revoke.mock.calls.flat()).toEqual([
        "blob:capture-0",
        "blob:capture-1",
    ]);
    root = createRoot(container);
});
