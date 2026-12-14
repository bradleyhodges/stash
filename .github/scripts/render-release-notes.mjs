import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { isPrerelease } from "../../packages/shared/src/release-version.ts";
import { readReleaseNotes } from "../../scripts/release/notes.mjs";

const { RELEASE_TAG: tag, RELEASE_NOTES_OUT_DIR: outDir } = process.env;
if (!tag) {
    console.error("RELEASE_TAG is required");
    process.exit(1);
}

try {
    const { file, json, markdown } = readReleaseNotes(tag);
    if (!file.published)
        throw new Error(`Cannot publish draft release notes for ${tag}.`);

    if (outDir) {
        mkdirSync(outDir, { recursive: true });
        writeFileSync(join(outDir, "release_notes.md"), markdown);
        writeFileSync(join(outDir, "release-notes.json"), json);
    }

    // Pass the validated tag and channel to the GitHub Release job
    if (process.env.GITHUB_OUTPUT)
        appendFileSync(
            process.env.GITHUB_OUTPUT,
            `tag=${tag}\nprerelease=${isPrerelease(tag)}\n`,
        );

    process.stdout.write(markdown);
} catch (error) {
    for (const message of error.message.split("\n")) {
        console.error(`::error::${message}`);
    }
    process.exitCode = 1;
}
