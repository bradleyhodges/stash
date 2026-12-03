import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { prepare as prepareChangelog } from "@semantic-release/changelog";

export { verifyConditions } from "@semantic-release/changelog";

const RELEASE_HEADING = /^# Stash (v\d+\.\d+\.\d+)(?= - |$)/gm;

/** Write the curated release notes to the changelog, including on a publish retry. */
export const prepare = async (config, context) => {
    const { cwd, nextRelease, logger } = context;
    const path = join(cwd, config.changelogFile);
    const changelog = existsSync(path)
        ? readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim()
        : "";
    const headings = changelog.matchAll(RELEASE_HEADING);
    const latestHeading = headings.next().value;

    if (latestHeading?.[1] !== nextRelease.gitTag)
        return prepareChangelog(config, context);

    // A failed image build can leave the same version on stable without a tag.
    const olderHeading = headings.next().value;
    const latestNotes = changelog.slice(0, olderHeading?.index).trim();
    const updatedNotes = nextRelease.notes.trim();

    if (latestNotes === updatedNotes) return;

    const history = olderHeading
        ? `\n${changelog.slice(olderHeading.index)}\n`
        : "";
    writeFileSync(path, `${updatedNotes}\n${history}`);
    logger.log("Update %s", path);
};
