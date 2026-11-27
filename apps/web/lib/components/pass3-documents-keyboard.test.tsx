import {
    PdfEditorCommentsPanel,
    PdfEditorRedactionsPanel,
} from "@repo/design-system/components/extend/pdf-editor-panels";
import { ownsPdfEditorShortcut } from "@repo/design-system/components/extend/pdf-editor-shortcuts";
import { act, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
    select: vi.fn(),
    scroll: vi.fn(),
    selectComment: vi.fn(),
    scrollComment: vi.fn(),
}));
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/plugin-redaction/dist/react/index.js",
    () => ({
        useRedaction: () => ({
            state: {
                pending: {
                    0: [
                        {
                            id: "mark",
                            page: 0,
                            kind: "text",
                            text: "Sensitive text",
                            markColor: "#000000",
                            rect: { origin: { x: 1, y: 2 } },
                        },
                    ],
                },
            },
            provides: { selectPending: sdk.select },
        }),
    }),
);
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/plugin-scroll/dist/react/index.js",
    () => ({
        useScrollCapability: () => ({
            provides: { forDocument: () => ({ scrollToPage: sdk.scroll }) },
        }),
    }),
);
vi.mock(
    "../../../../packages/design-system/node_modules/@embedpdf/plugin-annotation/dist/react/index.js",
    async (importOriginal) => {
        const original = await importOriginal<Record<string, unknown>>();

        return {
            ...original,
            useAnnotation: () => ({
                provides: { selectAnnotation: sdk.selectComment },
                state: {},
            }),
            getSelectedAnnotations: () => [],
            getSidebarAnnotationsWithRepliesGroupedByPage: () => ({
                0: [
                    {
                        annotation: {
                            object: {
                                id: "comment",
                                type: 1,
                                pageIndex: 0,
                                contents: "My note",
                                author: "Alex",
                                rect: { origin: { x: 0, y: 0 } },
                            },
                        },
                        replies: [],
                    },
                ],
            }),
        };
    },
);
vi.mock(
    "@repo/design-system/components/extend/pdf-editor-shared",
    async (importOriginal) => {
        const original = await importOriginal<Record<string, unknown>>();

        return {
            ...original,
            usePdfEditor: () => ({
                permissions: {
                    canModifyContents: true,
                    canModifyAnnotations: true,
                },
                scrollToAnnotation: sdk.scrollComment,
                notify: vi.fn(),
                openDialog: vi.fn(),
            }),
            PdfEditorScrollArea: ({ children }: { children: ReactNode }) => (
                <div>{children}</div>
            ),
            PdfEditorToolButton: ({
                label,
                children,
                ...props
            }: ButtonHTMLAttributes<HTMLButtonElement> & {
                label: string;
                size?: string;
            }) => (
                <button {...props} aria-label={label}>
                    {children}
                </button>
            ),
        };
    },
);
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    sdk.select.mockReset();
    sdk.scroll.mockReset();
    sdk.selectComment.mockReset();
    sdk.scrollComment.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

it("keeps portal and child-handled shortcuts out of the PDF editor", async () => {
    const shortcut = vi.fn();
    const portal = document.createElement("div");
    document.body.append(portal);
    try {
        await act(async () =>
            root.render(
                <div
                    role="toolbar"
                    aria-label="PDF tools"
                    onKeyDown={(event) => {
                        if (ownsPdfEditorShortcut(event)) shortcut(event.key);
                    }}
                >
                    <button type="button">Document</button>
                    <button
                        type="button"
                        onKeyDown={(event) => event.preventDefault()}
                    >
                        Child control
                    </button>
                    {createPortal(
                        <button type="button">Dialog</button>,
                        portal,
                    )}
                </div>,
            ),
        );
        for (const control of [
            ...container.querySelectorAll("button"),
            ...portal.querySelectorAll("button"),
        ])
            await act(async () =>
                control.dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "Delete",
                        bubbles: true,
                        cancelable: true,
                    }),
                ),
            );

        expect(shortcut).toHaveBeenCalledExactlyOnceWith("Delete");
    } finally {
        portal.remove();
    }
});
it("activates redaction cards with Enter and Space without taking keys from nested controls", async () => {
    await act(async () =>
        root.render(<PdfEditorRedactionsPanel documentId="doc" />),
    );
    const card = container.querySelector('[role="button"]');
    if (!card) throw new Error("Missing card");
    const select = sdk.select;
    for (const key of ["Enter", " "]) {
        const event = new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
        });
        await act(async () => card.dispatchEvent(event));
        expect(event.defaultPrevented).toBe(true);
    }
    expect(select).toHaveBeenCalledTimes(2);
    const nested = card.querySelector("button");
    if (!nested) throw new Error("Missing nested action");
    await act(async () =>
        nested.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: " ",
                bubbles: true,
                cancelable: true,
            }),
        ),
    );
    expect(select).toHaveBeenCalledTimes(2);
});

it("exposes comment selection as a native button separate from editing actions", async () => {
    await act(async () =>
        root.render(<PdfEditorCommentsPanel documentId="doc" />),
    );
    const select = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Select comment by Alex on page 1"]',
    );
    expect(select?.type).toBe("button");
    expect(select?.getAttribute("aria-pressed")).toBe("false");
    expect(select?.querySelector("button, textarea")).toBeNull();
    await act(async () => select?.click());
    expect(sdk.selectComment).toHaveBeenCalledOnce();
});

it.each(["Edit comment", "Reply"])(
    "focuses the composer opened with %s and keeps its clicks inside the editor",
    async (label) => {
        await act(async () =>
            root.render(<PdfEditorCommentsPanel documentId="doc" />),
        );
        const action = Array.from(container.querySelectorAll("button")).find(
            (button) =>
                button.getAttribute("aria-label") === label ||
                button.textContent?.trim() === label,
        );
        if (!action) throw new Error(`Missing ${label} action`);
        await act(async () => action.click());
        const textarea = container.querySelector("textarea");
        expect(textarea).not.toBeNull();
        expect(document.activeElement).toBe(textarea);
        for (const key of [" ", "Enter"]) {
            const event = new KeyboardEvent("keydown", {
                key,
                bubbles: true,
                cancelable: true,
            });
            await act(async () => textarea?.dispatchEvent(event));
            expect(event.defaultPrevented).toBe(false);
        }
        await act(async () => textarea?.click());
        expect(sdk.selectComment).not.toHaveBeenCalled();
        await act(async () =>
            textarea?.dispatchEvent(
                new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
            ),
        );
        expect(container.querySelector("textarea")).toBeNull();
    },
);
