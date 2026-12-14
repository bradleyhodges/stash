import type { ReleaseNotesFile } from "@repo/shared/release-notes";
import { expect, it } from "vitest";

import { selectAutoOpen, selectReopen } from "../releaseNotes";

const notes: ReleaseNotesFile[] = ["4.3.1", "4.3.0", "4.2.0"].map(
    (version) => ({
        version,
        published: true,
        date: "2026-10-24",
        changes: [{ type: "fix", text: "A test fixture" }],
    }),
);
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

it("opens the matching alpha notes for an unsuffixed pre-1.0 release", () => {
    const alphaNotes: ReleaseNotesFile[] = ["0.9.0", "0.8.2"].map(
        (version) => ({
            version,
            published: true,
            date: "2026-12-09",
            changes: [{ type: "note", text: "Alpha release" }],
        }),
    );

    expect(selectAutoOpen(alphaNotes, "0.8.2", "0.8.1")?.lead).toEqual([
        alphaNotes[1],
    ]);
    expect(selectAutoOpen(alphaNotes, "0.8.2", "0.8.2")).toBeNull();
    expect(selectReopen(alphaNotes, "0.8.2").lead).toEqual([alphaNotes[1]]);
});
