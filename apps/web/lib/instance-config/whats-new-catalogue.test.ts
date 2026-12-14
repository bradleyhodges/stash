import { expect, it, vi } from "vitest";

vi.mock("../../../../release-notes", () => ({
    releaseNotesFiles: {
        "4.2.0": {
            version: "4.2.0",
            published: true,
            date: "2026-10-01",
            changes: [{ type: "fix", text: "Restore saved settings" }],
        },
        "4.4.0": {
            version: "4.4.0",
            published: false,
            changes: [{ type: "new", text: "An upcoming feature" }],
        },
        "4.5.0": { version: "4.5.0", published: true, changes: [] },
        "4.3.0": {
            version: "4.3.0",
            published: true,
            date: "2026-10-25",
            changes: [{ type: "new", text: "Add a report" }],
        },
    },
}));

it("lists published notes newest first and skips drafts and invalid entries", async () => {
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
        const { RELEASE_NOTES } = await import("../releaseNotes");

        expect(RELEASE_NOTES.map(({ version }) => version)).toEqual([
            "4.3.0",
            "4.2.0",
        ]);
        expect(diagnostic).toHaveBeenCalledTimes(1);
    } finally {
        diagnostic.mockRestore();
    }
});
