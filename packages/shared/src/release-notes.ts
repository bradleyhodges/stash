import { z } from "zod";
import {
    getBaseVersion,
    isPrerelease,
    normalizeVersion,
    parseVersion,
} from "./release-version.ts";

export const RELEASE_CHANGE_TYPES = [
    "new",
    "improved",
    "fix",
    "security",
    "note",
] as const;

export type ReleaseChangeType = (typeof RELEASE_CHANGE_TYPES)[number];

/** Stored in whatsNewLastSeenVersion for an install that predates the dialog. */
export const WHATS_NEW_LEGACY = "legacy";

const DOCS_PREFIX = "https://docs.usestash.net/";
const RELEASES_TAG_URL = "https://github.com/bradleyhodges/stash/releases/tag";
const GITHUB_PREFIX = "https://github.com/bradleyhodges/stash/";

const SECTION_TITLES: Record<ReleaseChangeType, string> = {
    new: "New",
    improved: "Improved",
    fix: "Fixes",
    security: "Security",
    note: "Notes",
};

/** Links shown in release notes and What's New can reference Stash documentation or repository files. */
const releaseLinkUrlSchema = z
    .string()
    .refine(
        (url) => url.startsWith(DOCS_PREFIX) || url.startsWith(GITHUB_PREFIX),
        `must start with ${DOCS_PREFIX} or ${GITHUB_PREFIX}`,
    );

export const releaseChangeSchema = z.strictObject({
    type: z.enum(RELEASE_CHANGE_TYPES),
    text: z
        .string()
        .min(1)
        .max(120)
        .refine((text) => !text.includes("\n"), "one line")
        .refine((text) => !text.endsWith("."), "no trailing period"),
    refs: z
        .array(z.string().regex(/^#\d+$/))
        .max(3)
        .optional(),
    docs: releaseLinkUrlSchema.optional(),
});

export type ReleaseChange = z.infer<typeof releaseChangeSchema>;

export const releaseHighlightSchema = z.strictObject({
    title: z.string().min(1).max(40),
    body: z.string().min(1).max(400),
    docs: releaseLinkUrlSchema.optional(),
});

export type ReleaseHighlight = z.infer<typeof releaseHighlightSchema>;

const releaseNotesBaseSchema = z.strictObject({
    $schema: z.string().min(1).optional(),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    headline: z.string().min(1).max(80).optional(),
    upgradeWarning: z.string().min(1).max(160).optional(),
    highlights: z.array(releaseHighlightSchema).min(1).max(4).optional(),
});

export const releaseNotesFileSchema = z
    .discriminatedUnion("published", [
        // Authors can start an undated draft before recording the first change
        releaseNotesBaseSchema.extend({
            published: z.literal(false),
            date: z.never().optional(),
            changes: z.array(releaseChangeSchema),
        }),
        releaseNotesBaseSchema.extend({
            published: z.literal(true),
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            changes: z.array(releaseChangeSchema).min(1),
        }),
    ])
    .superRefine((file, ctx) => {
        // Reserve headlines and highlights for the x.y.0 notes in each release series
        if (parseVersion(file.version).patch <= 0) return;

        if (file.headline)
            ctx.addIssue({
                code: "custom",
                path: ["headline"],
                message: "only an x.y.0 file has a headline",
            });

        if (file.highlights)
            ctx.addIssue({
                code: "custom",
                path: ["highlights"],
                message: "only an x.y.0 file has highlights",
            });
    });

export type ReleaseNotesFile = z.infer<typeof releaseNotesFileSchema>;

/** Read the original 0.8.2 archive without rewriting it or making published optional for new files. */
export const parseStoredReleaseNotes = (
    raw: unknown,
): z.ZodSafeParseResult<ReleaseNotesFile> => {
    // The first alpha shipped with a date before the publication flag existed
    if (
        raw !== null &&
        typeof raw === "object" &&
        "version" in raw &&
        raw.version === "0.8.2" &&
        !("published" in raw)
    )
        return releaseNotesFileSchema.safeParse({ ...raw, published: true });

    return releaseNotesFileSchema.safeParse(raw);
};

/**
 * Checks that the release notes match the tag and include any required stable-release highlights.
 *
 * @param file - The validated release-note document.
 * @param tag - The Git tag to publish.
 *
 * @returns The issues that would block publishing, or an empty array when the notes are ready.
 */
export const releaseTagIssues = (
    file: ReleaseNotesFile,
    tag: string,
): string[] => {
    // A prerelease tag still reads the notes for its base version
    const issues: string[] = [];
    const base = getBaseVersion(normalizeVersion(tag));
    if (base !== file.version) {
        issues.push(`release-notes/${base}.json says version ${file.version}`);

        return issues;
    }

    // Reject unfinished drafts before the workflow builds an image
    if (!file.changes.length)
        issues.push(`tagging v${file.version} needs at least one change`);

    // Require headline and highlight content when promoting a stable x.y.0 release
    if (!isPrerelease(tag) && isMinorRelease(file.version)) {
        if (!file.headline)
            issues.push(`tagging v${file.version} needs a headline`);
        if (!file.highlights)
            issues.push(`tagging v${file.version} needs 1 to 4 highlights`);
    }

    return issues;
};

export interface WhatsNewState {
    runningVersion: string;
    lastSeenVersion: string | null;
}

export interface UpgradeWarning {
    version: string;
    text: string;
}

/**
 * Renders publication-ready Markdown for a release tag, preserving the configured section order.
 *
 * @param file - The validated release-note document.
 * @param tag - The published Git tag, when its version differs from the file version.
 *
 * @returns Markdown with a trailing newline.
 */
export const renderReleaseNotesMarkdown = (
    file: ReleaseNotesFile,
    tag?: string,
): string => {
    const titleVersion = tag ? normalizeVersion(tag) : file.version;
    const lines = [
        file.headline
            ? `# Stash v${titleVersion} - ${file.headline}`
            : `# Stash v${titleVersion}`,
    ];
    if (file.upgradeWarning) lines.push("", `**${file.upgradeWarning}**`);

    // Keep highlights before the change log so each stands out on its own
    for (const highlight of file.highlights ?? []) {
        lines.push(
            "",
            `### ${highlight.title}`,
            "",
            highlight.docs
                ? `${highlight.body} [${capitalize(releaseLinkLabel(highlight.docs))}](${highlight.docs})`
                : highlight.body,
        );
    }

    // Preserve the configured order and omit categories with no entries
    for (const type of RELEASE_CHANGE_TYPES) {
        const changes = file.changes.filter((change) => change.type === type);
        if (changes.length > 0)
            lines.push(
                "",
                `### ${SECTION_TITLES[type]}`,
                "",
                ...changes.map(renderChange),
            );
    }

    // Link stable patches back to the release notes that cover their feature series
    const parsed = parseVersion(titleVersion);
    if (!isPrerelease(titleVersion) && parsed.patch > 0) {
        lines.push(
            "",
            `Other release notes: ${RELEASES_TAG_URL}/v${parsed.major}.${parsed.minor}.0`,
        );
    }

    return `${lines.join("\n")}\n`;
};

export const releaseLinkLabel = (url: string): "docs" | "GitHub" =>
    url.startsWith(GITHUB_PREFIX) ? "GitHub" : "docs";

/**
 * Checks whether a version can carry the headline and highlights for its stable release series.
 *
 * @param version - The release version to check.
 *
 * @returns Whether it is a stable x.y.0 release from 1.0.0 onwards.
 */
export const isMinorRelease = (version: string): boolean => {
    const parsed = parseVersion(version);

    return !parsed.isPrerelease && parsed.patch === 0 && parsed.major > 0;
};

const capitalize = (text: string): string =>
    text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Renders one change with its optional references and link.
 *
 * @param change - The validated change entry.
 *
 * @returns A Markdown list item.
 */
const renderChange = (change: ReleaseChange): string => {
    let line = `- ${capitalize(change.text)}`;
    if (change.refs?.length) line += ` (${change.refs.join(", ")})`;
    if (change.docs)
        line += ` ([${releaseLinkLabel(change.docs)}](${change.docs}))`;

    return line;
};
