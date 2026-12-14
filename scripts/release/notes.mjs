import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
    parseStoredReleaseNotes,
    releaseTagIssues,
    renderReleaseNotesMarkdown,
} from "../../packages/shared/src/release-notes.ts";
import { getBaseVersion } from "../../packages/shared/src/release-version.ts";

const RELEASE_VERSION =
    /^v?\d+\.\d+\.\d+(?:-(?:alpha|beta|rc|next|dev|canary)(?:\.\d+)?)?$/;

/** Read the original JSON and render the validated notes for a release tag. */
export const readReleaseNotes = (tag, cwd = process.cwd()) => {
    if (!RELEASE_VERSION.test(tag))
        throw new Error(`Invalid release tag ${tag}`);

    const path = `release-notes/${getBaseVersion(tag)}.json`;
    let json;
    try {
        json = readFileSync(join(cwd, path), "utf8");
    } catch (error) {
        if (error.code !== "ENOENT") throw error;

        throw new Error(`Add entries to ${path} before tagging.`, {
            cause: error,
        });
    }

    let raw;
    try {
        raw = JSON.parse(json);
    } catch (error) {
        throw new Error(`${path} contains invalid JSON`, { cause: error });
    }

    const result = parseStoredReleaseNotes(raw);
    if (!result.success) {
        const issues = result.error.issues.map(
            (issue) => `${issue.path.join(".") || "File"}: ${issue.message}`,
        );

        throw new Error([`${path} is invalid`, ...issues].join("\n"));
    }

    const issues = releaseTagIssues(result.data, tag);
    if (issues.length > 0) throw new Error(issues.join("\n"));

    return {
        path,
        file: result.data,
        json,
        markdown: renderReleaseNotesMarkdown(result.data, tag),
    };
};

/** Validate curated notes before semantic-release prepares the version commit or image. */
export const generateNotes = (_config, { cwd, nextRelease, options }) => {
    try {
        return readReleaseNotes(nextRelease.gitTag, cwd).markdown;
    } catch (error) {
        if (options.dryRun && error.cause?.code === "ENOENT")
            return error.message;

        throw error;
    }
};
