import { PdfEditorPropertiesPanel } from "@repo/design-system/components/extend/pdf-editor-properties";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
    canModifyAnnotations: true,
    contents: "Existing note",
    openDialog: vi.fn(),
    renameField: vi.fn(),
    shareField: vi.fn(),
    widget: false,
}));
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
                    id: sdk.widget ? "field" : "note",
                    type: sdk.widget ? 20 : 1,
                    pageIndex: 0,
                    contents: sdk.contents,
                    rect: { origin: { x: 0, y: 0 } },
                    ...(sdk.widget
                        ? { field: { name: "Invoice ID", type: 6, flag: 0 } }
                        : {}),
                },
            },
        ],
    }),
);
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/plugin-form/dist/react/index.js",
    async (importOriginal) => ({
        ...(await importOriginal<Record<string, unknown>>()),
        useFormCapability: () => ({
            provides: {
                renameField: sdk.renameField,
                shareField: sdk.shareField,
            },
        }),
    }),
);
vi.mock(
    "@repo/design-system/components/extend/pdf-editor-shared",
    async (importOriginal) => ({
        ...(await importOriginal<Record<string, unknown>>()),
        usePdfEditor: () => ({
            openDialog: sdk.openDialog,
            permissions: {
                canModifyAnnotations: sdk.canModifyAnnotations,
                canFillForms: true,
            },
        }),
    }),
);
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    vi.clearAllMocks();
    sdk.canModifyAnnotations = true;
    sdk.contents = "Existing note";
    sdk.widget = false;
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

it("disables field definition controls when the document only allows filling", async () => {
    sdk.widget = true;
    sdk.canModifyAnnotations = false;
    await act(async () =>
        root.render(<PdfEditorPropertiesPanel documentId="doc" />),
    );

    const fieldName = container.querySelector("#pdf-editor-field-name-field");
    const settings = fieldName?.closest("fieldset");
    expect(settings?.disabled).toBe(true);
    expect(fieldName?.matches(":disabled")).toBe(true);
    expect(
        settings?.querySelectorAll('[role="switch"][data-disabled]').length,
    ).toBe(4);
});

it("checks the live annotation permission before sharing a field definition", async () => {
    sdk.widget = true;
    sdk.renameField.mockReturnValue({
        wait: (done: (result: object) => void) =>
            done({
                outcome: "conflict",
                fieldName: "Shared",
                targetAnnotationId: "existing",
            }),
    });
    const render = async () =>
        act(async () =>
            root.render(<PdfEditorPropertiesPanel documentId="doc" />),
        );
    await render();
    const fieldName = container.querySelector<HTMLInputElement>(
        "#pdf-editor-field-name-field",
    );
    expect(fieldName?.matches(":disabled")).toBe(false);
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(fieldName, "Shared");
        fieldName?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
        fieldName?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(sdk.renameField).toHaveBeenCalledExactlyOnceWith(
        "field",
        "Shared",
        "doc",
    );
    const dialog = sdk.openDialog.mock.calls[0][0];

    sdk.canModifyAnnotations = false;
    await render();
    await act(async () => dialog.onConfirm());

    expect(sdk.shareField).not.toHaveBeenCalled();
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
