import { afterEach, describe, expect, it, vi } from "vitest";

import {
    normalizeDocumentWebLink,
    normalizeDocxLink,
    openDocumentWebLink,
} from "../components/extend/document-links";

afterEach(() => vi.unstubAllGlobals());

describe("document web links", () => {
    it("keeps HTTP and HTTPS addresses and adds HTTPS to authored bare hosts", () => {
        expect(normalizeDocumentWebLink("  HTTPS://example.test/a  ")).toBe(
            "https://example.test/a",
        );
        expect(normalizeDocumentWebLink("http://localhost:6350/a")).toBe(
            "http://localhost:6350/a",
        );
        expect(normalizeDocumentWebLink("example.test/a", true)).toBe(
            "https://example.test/a",
        );
        expect(normalizeDocumentWebLink("example.test/a")).toBeNull();
    });

    it.each([
        "",
        "/relative",
        "//example.test",
        "https:///example.test",
        "https://user@example.test",
        "https://example.test:invalid",
        "https://example.test\\path",
        "https://example.test\n",
        "mailto:editor@example.test",
        "urn:example:document",
    ])("rejects %j as an authored and imported web destination", (input) => {
        expect(normalizeDocumentWebLink(input)).toBeNull();
        expect(normalizeDocumentWebLink(input, true)).toBeNull();
    });

    it("preserves DOCX bookmarks and accepts web addresses", () => {
        expect(normalizeDocxLink("#section-two")).toBe("#section-two");
        expect(normalizeDocxLink("example.test/article")).toBe(
            "https://example.test/article",
        );
        expect(normalizeDocxLink("#")).toBeNull();
    });

    it("opens only normalized destinations with opener and referrer protections", () => {
        const open = vi.fn();
        vi.stubGlobal("window", { open });

        expect(openDocumentWebLink("urn:example:document")).toBe(false);
        expect(open).not.toHaveBeenCalled();
        expect(openDocumentWebLink("HTTPS://example.test/a")).toBe(true);
        expect(open).toHaveBeenCalledExactlyOnceWith(
            "https://example.test/a",
            "_blank",
            "noopener,noreferrer",
        );
    });
});
