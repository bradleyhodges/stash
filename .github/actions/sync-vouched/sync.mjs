import { appendFile, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const sources = [
    ["mitchellh/vouch", "main"],
    ["ghostty-org/ghostty", "main"],
    ["connorgallopo/Tracearr", "main"],
    ["aniftyco/awesome-tailwindcss", "master"],
    ["triggerdotdev/trigger.dev", "main"],
    ["cloudflare/workers-sdk", "main"],
];

const entryPattern =
    /^(?<denounced>-?)(?:(?<platform>[a-z0-9_-]+):)?(?<username>[^\s:]+)(?:[ \t]+(?<reason>.*))?$/iu;
const githubUsername =
    /^(?=[a-z0-9-]{1,39}(?:\[bot\])?$)[a-z0-9]+(?:-[a-z0-9]+)*(?:\[bot\])?$/u;
const importedReason =
    /^\[[a-z0-9_.-]+\/[a-z0-9_.-]+(?:, [a-z0-9_.-]+\/[a-z0-9_.-]+)*\](?: |$)/iu;
const maxBytes = 512 * 1024;

/** Parse the Trustdown records Vouch consumes, retaining local lines verbatim. */
const parse = (text, source) =>
    text
        .replace(/\r?\n$/u, "")
        .split(/\r?\n/u)
        .map((line, index) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith("#")) return { line };

            const match = entryPattern.exec(trimmed)?.groups;
            const platform = match?.platform?.toLowerCase() ?? "github";
            const username = match?.username.toLowerCase();
            if (
                !username ||
                (platform === "github" && !githubUsername.test(username))
            )
                throw new Error(
                    `Invalid Trustdown entry in ${source}:${index + 1}`,
                );

            return {
                line,
                username,
                platform,
                denounced: Boolean(match.denounced),
                reason: match.reason ?? "",
            };
        });

/** Render a stable order while keeping the repository's comments and local reasons. */
const render = (records) => {
    const comments = records
        .filter((record) => !record.username)
        .map((record) => record.line);
    const entries = records.filter((record) => record.username);
    entries.sort((left, right) =>
        left.username.localeCompare(right.username, "en"),
    );

    return `${[...comments, ...entries.map((record) => record.line)].join("\n")}\n`;
};

/** Rebuild inherited decisions while preserving local votes through temporary conflicts. */
export const mergeVouches = (activeText, heldText, upstream) => {
    const active = parse(activeText, ".github/VOUCHED.td").filter(
        (record) =>
            record.platform !== "github" || !importedReason.test(record.reason),
    );
    const held = parse(heldText, ".github/VOUCHED.local-conflicts.td");
    const activeHandles = new Set(
        active
            .filter((record) => record.platform === "github")
            .map((record) => record.username),
    );

    // A newer local entry replaces an older held decision for the same account.
    const local = [
        ...active.filter((record) => record.username),
        ...held.filter(
            (record) => record.username && !activeHandles.has(record.username),
        ),
    ];
    const decisions = new Map();

    const addVote = (record, source) => {
        if (record.platform !== "github") return;

        const votes = decisions.get(record.username) ?? {
            vouched: [],
            denounced: [],
        };
        votes[record.denounced ? "denounced" : "vouched"].push({
            ...record,
            source,
        });
        decisions.set(record.username, votes);
    };

    for (const record of local) addVote(record);
    for (const { source, text } of upstream) {
        for (const record of parse(text, source)) addVote(record, source);
    }

    const activeRecords = active.filter(
        (record) => !record.username || record.platform !== "github",
    );
    const heldRecords = held.filter((record) => !record.username);
    const counts = { vouched: 0, denounced: 0, conflicts: 0 };

    for (const { vouched, denounced } of decisions.values()) {
        const votes = [...vouched, ...denounced];
        const localVotes = votes.filter((vote) => !vote.source);

        if (vouched.length && denounced.length) {
            heldRecords.push(...localVotes);
            counts.conflicts++;
            continue;
        }

        if (localVotes.length) {
            activeRecords.push(localVotes[0]);
            continue;
        }

        const chosen = votes.find((vote) => vote.reason) ?? votes[0];
        const origins = [
            ...new Set([chosen.source, ...votes.map((vote) => vote.source)]),
        ];
        const reason = chosen.reason ? ` ${chosen.reason}` : "";
        const prefix = chosen.denounced ? "-" : "";
        activeRecords.push({
            ...chosen,
            line: `${prefix}${chosen.username} [${origins.join(", ")}]${reason}`,
        });
        counts[chosen.denounced ? "denounced" : "vouched"]++;
    }

    return { active: render(activeRecords), held: render(heldRecords), counts };
};

/** Download a public raw list with bounded retries, time, and response size. */
const fetchList = async (source, branch) => {
    const url = `https://raw.githubusercontent.com/${source}/${branch}/.github/VOUCHED.td`;

    for (let attempt = 1; ; attempt++) {
        try {
            const response = await fetch(url, {
                redirect: "error",
                signal: AbortSignal.timeout(8000),
            });
            if (!response.ok) {
                await response.body?.cancel();
                throw new Error(`HTTP ${response.status}`);
            }

            const chunks = [];
            let bytes = 0;
            for await (const chunk of response.body) {
                bytes += chunk.byteLength;
                if (bytes > maxBytes)
                    throw new Error(
                        "Response exceeds the Trustdown size limit",
                    );

                chunks.push(chunk);
            }

            return new TextDecoder("utf-8", { fatal: true }).decode(
                Buffer.concat(chunks, bytes),
            );
        } catch (error) {
            if (attempt === 3)
                throw new Error(`Could not fetch ${source}: ${error.message}`, {
                    cause: error,
                });

            await delay(500 * attempt);
        }
    }
};

/** Refresh both working files only after all trusted sources fetch and parse successfully. */
export const syncVouches = async (
    activePath,
    heldPath,
    download = fetchList,
) => {
    const [active, held, upstream] = await Promise.all([
        readFile(activePath, "utf8"),
        readFile(heldPath, "utf8"),
        Promise.all(
            sources.map(async ([source, branch]) => ({
                source,
                text: await download(source, branch),
            })),
        ),
    ]);
    const merged = mergeVouches(active, held, upstream);

    if (merged.active !== active) await writeFile(activePath, merged.active);
    if (merged.held !== held) await writeFile(heldPath, merged.held);

    return {
        changed: merged.active !== active || merged.held !== held,
        ...merged.counts,
    };
};

if (import.meta.main) {
    const { changed, vouched, denounced, conflicts } = await syncVouches(
        new URL("../../VOUCHED.td", import.meta.url),
        new URL("../../VOUCHED.local-conflicts.td", import.meta.url),
    );

    console.log(
        `Trusted lists: ${vouched} inherited vouches, ${denounced} inherited denouncements, ${conflicts} conflicts omitted. ${changed ? "Files updated." : "No changes."}`,
    );
    if (process.env.GITHUB_OUTPUT)
        await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}
