import { describe, expect, it } from "vitest";

import {
    CSRF_TOKEN_LENGTH,
    createPortalCsrfToken,
    isPortalCsrfToken,
    resolvePortalCsrfToken,
} from "./csrf-token";

describe("resolvePortalCsrfToken", () => {
    it("keeps a valid cookie token", () => {
        const token = createPortalCsrfToken();

        expect(resolvePortalCsrfToken(token)).toEqual({
            token,
            issued: false,
        });
    });

    it("issues a token when the cookie is missing or invalid", () => {
        for (const cookieValue of [
            undefined,
            "",
            "too-short",
            `${"a".repeat(CSRF_TOKEN_LENGTH - 1)}!`,
        ]) {
            const resolved = resolvePortalCsrfToken(cookieValue);

            expect(resolved.issued).toBe(true);
            expect(isPortalCsrfToken(resolved.token)).toBe(true);
        }
    });
});
