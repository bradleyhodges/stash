import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { readReleaseNotes } from "../../scripts/release/notes.mjs";

const { RELEASE_TAG: tag, RELEASE_NOTES_OUT_DIR: outDir } = process.env;
if (!tag) {
    console.error("RELEASE_TAG is required");
    process.exit(1);
}

try {
    const { json, markdown } = readReleaseNotes(tag);
    if (outDir) {
        mkdirSync(outDir, { recursive: true });
        writeFileSync(join(outDir, "release_notes.md"), markdown);
        writeFileSync(join(outDir, "release-notes.json"), json);
    }

    process.stdout.write(markdown);
} catch (error) {
    for (const message of error.message.split("\n")) {
        console.error(`::error::${message}`);
    }
    process.exitCode = 1;
}
