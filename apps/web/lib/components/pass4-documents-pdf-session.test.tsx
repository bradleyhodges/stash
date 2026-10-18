import { createPdfEditorDocumentSession } from "@repo/design-system/components/extend/pdf-editor-document-session";
import { describe, expect, it, vi } from "vitest";

describe("PDF editor document ownership", () => {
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
