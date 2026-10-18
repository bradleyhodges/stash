import { PdfEditorPropertiesPanel } from "@repo/design-system/components/extend/pdf-editor-properties";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ contents: "Existing note" }));
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/plugin-annotation/dist/react/index.js",
    async (importOriginal) => ({
        ...(await importOriginal<Record<string, unknown>>()),
        useAnnotationCapability: () => ({ provides: null }),
        useAnnotation: () => ({
            provides: { isAnnotationStructurallyLocked: () => false },
            state: {},
        }),
        getSelectedAnnotations: () => [
            {
                object: {
                    id: "note",
                    type: 1,
                    pageIndex: 0,
                    contents: sdk.contents,
                    rect: { origin: { x: 0, y: 0 } },
                },
            },
        ],
    }),
);
vi.mock(
    "@repo/design-system/components/extend/pdf-editor-shared",
    async (importOriginal) => ({
        ...(await importOriginal<Record<string, unknown>>()),
        usePdfEditor: () => ({ permissions: { canModifyAnnotations: true } }),
    }),
);
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
it("keeps one persistent visible Note label associated with its textarea while content changes", async () => {
    await act(async () =>
        root.render(<PdfEditorPropertiesPanel documentId="doc" />),
    );
    const textarea = container.querySelector("textarea");
    if (!textarea) throw new Error("Missing note editor");
    expect(textarea.labels?.length).toBe(1);
    expect(textarea.labels?.[0].textContent).toBe("Note");
    const id = textarea.id;
    sdk.contents = "Updated note";
    await act(async () =>
        root.render(<PdfEditorPropertiesPanel documentId="doc" />),
    );
    expect(container.querySelector("textarea")?.id).toBe(id);
    expect(textarea.value).toBe("Updated note");
    expect(textarea.labels?.[0].textContent).toBe("Note");
});
