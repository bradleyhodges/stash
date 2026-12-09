import { readFileSync, writeFileSync } from "node:fs";

const FIRST_STABLE_ROW = "| No stable release yet    | —                  |";

/** Replace only the version values in the Supported Versions table. */
const updateSupportedVersions = (policy, tag) => {
    const version = /^v([1-9]\d*\.\d+\.\d+)$/.exec(tag)?.[1];
    if (!version)
        throw new Error(`Expected a stable Stash release tag, got ${tag}.`);

    const series = version.split(".").slice(0, 2).join(".");
    const sections = policy.split(/(?=^#{1,2}[ \t])/m);
    const sectionIndex = sections.findIndex((section) =>
        /^## Supported Versions[ \t]*\r?\n/.test(section),
    );
    if (sectionIndex === -1)
        throw new Error(
            "SECURITY.md is missing its Supported Versions section.",
        );

    // Fill the table when the first supported stable series is published
    if (sections[sectionIndex].includes(FIRST_STABLE_ROW)) {
        const stableRows = [
            `| ${version} (latest release) | :white_check_mark: |`,
            `| ${series}.x | :white_check_mark: |`,
            `| < ${series} | :x: |`,
        ];
        sections[sectionIndex] = sections[sectionIndex].replace(
            FIRST_STABLE_ROW,
            stableRows.join("\n"),
        );

        return sections.join("");
    }

    const rows = [
        [
            "latest release",
            /^(\|[ \t]*)\d+\.\d+\.\d+(?= \(latest release\)[ \t]*\|)/m,
            version,
        ],
        ["supported series", /^(\|[ \t]*)\d+\.\d+(?=\.x[ \t]*\|)/m, series],
        [
            "unsupported versions",
            /^(\|[ \t]*<[ \t]*)\d+\.\d+(?=[ \t]*\|)/m,
            series,
        ],
    ];

    for (const [name, pattern, value] of rows) {
        if (!pattern.test(sections[sectionIndex]))
            throw new Error(
                `The Supported Versions table is missing the ${name} row.`,
            );

        sections[sectionIndex] = sections[sectionIndex].replace(
            pattern,
            (_match, prefix) => `${prefix}${value}`,
        );
    }

    return sections.join("");
};

/** Sync the policy to GitHub's latest published release. */
const syncSupportedVersions = async () => {
    const { GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
    const response = await fetch(
        `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/releases/latest`,
        { headers: { Authorization: `Bearer ${GH_TOKEN}` } },
    );

    if (response.status === 404) {
        console.log("No published stable release to sync.");
        return;
    }
    if (!response.ok)
        throw new Error(
            `Could not look up the latest GitHub release (HTTP ${response.status}).`,
        );

    const { tag_name: tag } = await response.json();
    const path = "SECURITY.md";
    const policy = readFileSync(path, "utf8");
    const updatedPolicy = updateSupportedVersions(policy, tag);
    if (updatedPolicy === policy) return;

    writeFileSync(path, updatedPolicy, "utf8");
    console.log(`Updated supported security versions for ${tag}.`);
};

await syncSupportedVersions();
