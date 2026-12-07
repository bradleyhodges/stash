import { expect, it, vi } from "vitest";

vi.mock("../../../../release-notes", () => ({
    releaseNotesFiles: {
        "4.2.0": {
            version: "4.2.0",
            date: "2026-10-01",
            changes: [{ type: "fix", text: "Restore saved settings" }],
        },
        "4.4.0": { version: "4.4.0", date: "2026-11-15", changes: [] },
        "4.3.0": {
            version: "4.3.0",
            date: "2026-10-25",
            changes: [{ type: "new", text: "Add a report" }],
        },
    },
}));

it("loads valid release notes newest first when a catalogue entry is invalid", async () => {
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
        const { RELEASE_NOTES } = await import("../releaseNotes");

        expect(RELEASE_NOTES.map(({ version }) => version)).toEqual([
            "4.3.0",
            "4.2.0",
        ]);
    } finally {
        diagnostic.mockRestore();
    }
});
