import { createPdfEditorDocumentSession } from "@repo/design-system/components/extend/pdf-editor-document-session";
import { usePdfAnnotationEvents } from "@repo/design-system/components/extend/use-pdf-annotation-events";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

type Capability = NonNullable<Parameters<typeof usePdfAnnotationEvents>[0]>;

const AnnotationObserver = ({
    capability,
    id,
    onChange,
}: {
    capability: Capability;
    id: string;
    onChange: NonNullable<Parameters<typeof usePdfAnnotationEvents>[3]>;
}) => {
    usePdfAnnotationEvents(capability, id, undefined, onChange);
    return null;
};

describe("PDF editor document ownership", () => {
    it("debounces across re-renders and discards superseded and retired annotation exports", async () => {
        const unsubscribe = vi.fn();
        const onAnnotationEvent = vi.fn(
            (
                _listener: (event: {
                    type: string;
                    committed: boolean;
                    documentId: string;
                }) => void,
            ) => unsubscribe,
        );
        const wait = vi.fn((_resolve: (items: unknown[]) => void) => {});
        const forDocument = vi.fn(() => ({
            onAnnotationEvent,
            exportAnnotations: () => ({ wait }),
        }));
        const capability = { forDocument } as unknown as Capability;
        const changes = vi.fn();
        const root = createRoot(document.createElement("div"));
        const render = (id: string, version: number) =>
            act(async () =>
                root.render(
                    <AnnotationObserver
                        capability={capability}
                        id={id}
                        onChange={(items) => changes(version, items)}
                    />,
                ),
            );
        const commit = (documentId: string) =>
            onAnnotationEvent.mock.lastCall?.[0]({
                type: "update",
                committed: true,
                documentId,
            });
        vi.useFakeTimers();
        try {
            await render("first", 1);
            commit("first");
            await render("first", 2);
            vi.advanceTimersByTime(400);
            expect(forDocument).toHaveBeenCalledOnce();
            expect(wait).toHaveBeenCalledOnce();

            commit("first");
            wait.mock.calls[0][0](["older snapshot"]);
            vi.advanceTimersByTime(400);
            wait.mock.calls[1][0](["latest snapshot"]);
            expect(changes).toHaveBeenCalledExactlyOnceWith(2, [
                "latest snapshot",
            ]);

            commit("first");
            vi.advanceTimersByTime(400);
            await render("second", 3);
            wait.mock.calls[2][0](["retired document"]);
            expect(changes).toHaveBeenCalledTimes(1);
            expect(unsubscribe).toHaveBeenCalledOnce();
        } finally {
            await act(async () => root.unmount());
            vi.useRealTimers();
        }
    });

    it("releases a late open after its source session ended", () => {
        const close = vi.fn();
        const session = createPdfEditorDocumentSession(close);
        session.dispose();
        expect(session.opened("stale")).toBe(false);
        expect(session.isCurrent()).toBe(false);
        expect(close).toHaveBeenCalledExactlyOnceWith("stale");
    });

    it("releases the current document once across repeated cleanup", () => {
        const close = vi.fn();
        const session = createPdfEditorDocumentSession(close);
        expect(session.opened("current")).toBe(true);
        expect(session.isCurrent()).toBe(true);
        session.dispose();
        session.dispose();
        expect(session.opened("current")).toBe(false);
        expect(close).toHaveBeenCalledExactlyOnceWith("current");
    });

    it("keeps replacement and StrictMode sessions independent", () => {
        const close = vi.fn();
        const previous = createPdfEditorDocumentSession(close);
        const current = createPdfEditorDocumentSession(close);
        previous.dispose();
        expect(previous.opened("previous")).toBe(false);
        expect(current.opened("replacement")).toBe(true);
        expect(current.isCurrent()).toBe(true);
        expect(close.mock.calls).toEqual([["previous"]]);
        current.dispose();
        expect(close.mock.calls).toEqual([["previous"], ["replacement"]]);
    });
});
