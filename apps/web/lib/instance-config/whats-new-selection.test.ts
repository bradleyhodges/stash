import type { ReleaseNotesFile } from "@repo/shared/release-notes";
import { expect, it } from "vitest";

import {
    parseReleaseNotes,
    RELEASE_NOTES,
    selectAutoOpen,
    selectReopen,
} from "../releaseNotes";

const notes: ReleaseNotesFile[] = ["4.3.1", "4.3.0", "4.2.0"].map(
    (version) => ({
        version,
        date: "2026-10-24",
        changes: [{ type: "fix", text: "A test fixture" }],
    }),
);
it("does not publish the imported Tracearr sample", () =>
    expect(RELEASE_NOTES).toEqual([]));
it("opens current minor notes for legacy accounts", () => {
    expect(
        selectAutoOpen(notes, "4.3.1", "legacy")?.lead.map(
            (note) => note.version,
        ),
    ).toEqual(["4.3.0"]);
});
it.each([null, "4.3.1", "4.4.0", "4.3.0"])(
    "does not auto-open for unseen, dismissed, downgraded or patch-only state %s",
    (lastSeen) => {
        expect(selectAutoOpen(notes, "4.3.1", lastSeen)).toBeNull();
    },
);
it("opens new minor releases and matching prerelease notes", () => {
    expect(selectAutoOpen(notes, "4.3.1", "4.2.0")?.patches[0].version).toBe(
        "4.3.1",
    );
    expect(
        selectAutoOpen(notes, "4.3.0-beta.2", "4.3.0-beta.1")?.lead[0].version,
    ).toBe("4.3.0");
});
it("reopens notes without including future releases", () => {
    expect(
        selectReopen(notes, "4.2.1").lead.map((note) => note.version),
    ).toEqual(["4.2.0"]);
});
it("validates the bundled catalogue", () => {
    expect(
        parseReleaseNotes(
            Object.fromEntries(notes.map((note) => [note.version, note])),
        ),
    ).toEqual(notes);
});
