import { ESignatureBlock } from "@repo/design-system/components/blocks/e-signature";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@repo/design-system/components/extend/pdf-viewer", () => ({
    PDFViewer: () => null,
}));
vi.mock(
    "@repo/design-system/components/extend/pdf-block-resizable-shell",
    () => ({
        PdfBlockResizableShell: ({ right }: { right: ReactNode }) => right,
    }),
);
vi.mock("@repo/design-system/components/extend/document-scroll-area", () => ({
    DocumentScrollArea: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@repo/design-system/components/ui/scroll-area", () => ({
    ScrollArea: "div",
}));
vi.mock("@repo/design-system/components/ui/dialog", () => ({
    Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
        open ? children : null,
    DialogHeader: "header",
    DialogTitle: "h2",
    DialogDescription: "p",
    DialogContent: "section",
    DialogFooter: "footer",
}));

const pads = vi.hoisted(
    () => [] as (EventTarget & { off: ReturnType<typeof vi.fn> })[],
);
vi.mock(
    "@repo/design-system/node_modules/signature_pad/dist/signature_pad.js",
    () => ({
        default: class extends EventTarget {
            off = vi.fn();
            clear = vi.fn();
            constructor() {
                super();
                pads.push(this);
            }
        },
    }),
);

it("preserves unconfirmed ink on resize and ignores a saved signature decoded after cancellation", async () => {
    let width = 300;
    let notifyResize = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(private readonly notify: () => void) {}
            observe(element: Element) {
                if (element.querySelector("canvas")) notifyResize = this.notify;
            }
            disconnect = disconnect;
        },
    );
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(
        () => width,
    );
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(180);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
        () => width - 16,
    );
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(65);

    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        setTransform: vi.fn(),
        scale: vi.fn(),
        drawImage,
    } as unknown as CanvasRenderingContext2D);
    const saved = "data:image/png;base64,dGVzdA==";
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(saved);
    let finishDecode = () => {};
    const decode = vi.fn(
        () =>
            new Promise<void>((resolve) => {
                finishDecode = resolve;
            }),
    );
    vi.stubGlobal(
        "Image",
        class {
            decode = decode;
        },
    );

    const element = document.createElement("div");
    const root = createRoot(element);
    const button = (label: string): HTMLButtonElement => {
        const match = [...element.querySelectorAll("button")].find(
            (item) => item.textContent === label,
        );
        if (!match) throw new Error(`Missing button: ${label}`);
        return match;
    };

    try {
        await act(async () => root.render(<ESignatureBlock />));
        await act(async () => button("Sign").click());
        await act(async () => {
            await vi.dynamicImportSettled();
            await vi.waitFor(() => expect(pads).toHaveLength(1));
        });
        expect(pads).toHaveLength(1);
        const removeStrokeListener = vi.spyOn(pads[0], "removeEventListener");
        await act(async () => {
            pads[0].dispatchEvent(new Event("endStroke"));
        });
        expect(button("Confirm").disabled).toBe(false);

        // A narrower guide should copy the live bitmap back onto the same pad.
        const canvas = element.querySelector("canvas");
        width = 240;
        await act(async () => notifyResize());
        expect(drawImage).toHaveBeenCalledWith(canvas, 0, 0);
        expect(drawImage).toHaveBeenLastCalledWith(
            expect.any(HTMLCanvasElement),
            0,
            0,
            224,
            65,
        );
        expect(pads).toHaveLength(1);
        expect(button("Confirm").disabled).toBe(false);

        await act(async () => button("Confirm").click());
        expect(disconnect).toHaveBeenCalledOnce();
        expect(pads[0].off).toHaveBeenCalledOnce();
        expect(removeStrokeListener).toHaveBeenCalledExactlyOnceWith(
            "endStroke",
            expect.any(Function),
        );
        await act(async () => button("Edit").click());
        await act(async () => {
            await vi.dynamicImportSettled();
        });
        expect(decode).toHaveBeenCalledOnce();
        await act(async () => button("Cancel").click());
        drawImage.mockClear();
        await act(async () => finishDecode());
        expect(drawImage).not.toHaveBeenCalled();
        expect(pads).toHaveLength(1);

        // A subsequent editing session restores the saved signature on its own canvas.
        await act(async () => button("Edit").click());
        await act(async () => {
            await vi.dynamicImportSettled();
        });
        await act(async () => finishDecode());
        expect(button("Confirm").disabled).toBe(false);
        expect(drawImage).toHaveBeenCalledExactlyOnceWith(
            expect.any(window.Image),
            0,
            0,
            224,
            65,
        );
    } finally {
        await act(async () => root.unmount());
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    }
});
