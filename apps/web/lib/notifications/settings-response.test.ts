import { describe, expect, it } from "vitest";

import { jobRequestError } from "../jobs/model";
import { settingsAccessDenied, settingsResponse } from "./settings-response";

describe("settings response failures", () => {
    it("keeps explicit CSRF failures separate from lost access", async () => {
        const error = await settingsResponse(
            Response.json(
                { error: "Reload", code: "csrf_invalid" },
                { status: 403 },
            ),
            "Unavailable",
        ).catch((error: unknown) => error);
        expect(settingsAccessDenied(error)).toBe(false);
        expect(error).toMatchObject({ status: 403, code: "csrf_invalid" });
    });
    it("shows the fixed recovery-key message for a blocked backup command", async () => {
        const error = await settingsResponse(
            Response.json(
                { error: "Internal details", code: "recovery_key_unavailable" },
                { status: 409 },
            ),
            "Unavailable",
        ).catch((error: unknown) => error);
        expect(jobRequestError(error, "Unavailable")).toBe(
            "The saved backup recovery key could not be read. Check the Backups settings.",
        );
    });
    it.each([401, 403])(
        "retains access denial %s even for an HTML proxy response",
        async (status) => {
            const error = await settingsResponse(
                new Response("<html>Denied</html>", { status }),
                "Unavailable",
            ).catch((error: unknown) => error);
            expect(settingsAccessDenied(error)).toBe(true);
            expect(error).toMatchObject({ message: "Unavailable", status });
        },
    );
    it("distinguishes transient JSON failures and retains safe API messages", async () => {
        const error = await settingsResponse(
            Response.json(
                { error: "Temporarily unavailable" },
                { status: 503 },
            ),
            "Unavailable",
        ).catch((error: unknown) => error);
        expect(settingsAccessDenied(error)).toBe(false);
        expect(error).toMatchObject({
            message: "Temporarily unavailable",
            status: 503,
        });
    });
    it("rejects invalid successful responses and returns valid settings", async () => {
        await expect(
            settingsResponse(new Response("not json"), "Unavailable"),
        ).rejects.toThrow("Unavailable");
        await expect(
            settingsResponse(Response.json({ version: 1 }), "Unavailable"),
        ).resolves.toEqual({ version: 1 });
    });
});
