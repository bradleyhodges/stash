import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const MANIFEST = ".stash-diagnostics.json";
const SCRIPTS = [
    "apps/server/dist",
    "apps/web/.next/server",
    "apps/web/.next/static",
    "docker",
];

/** Hash packaged application code, including file names so additions and removals also opt out. */
const applicationDigest = async (root) => {
    const digest = createHash("sha512");
    const files = ["apps/web/server.js"];
    for (const directory of SCRIPTS) {
        const paths = await readdir(join(root, directory), { recursive: true });
        for (const path of paths)
            if (/\.[cm]?js$/.test(path)) files.push(join(directory, path));
    }

    for (const file of files.sort()) {
        const bytes = await readFile(join(root, file));
        digest
            .update(file)
            .update("\0")
            .update(String(bytes.length))
            .update("\0")
            .update(bytes);
    }

    return digest.digest("hex");
};

/** Store public ingestion keys with the final image's revision and code digest, never the upload token. */
export const recordDiagnostics = async (root, env) => {
    const {
        APP_COMMIT: revision,
        STASH_SENTRY_APP_DSN: app,
        STASH_SENTRY_CORE_DSN: core,
    } = env;
    if (
        !/^[a-f0-9]{40}$/.test(revision) ||
        ![app, core].every((dsn) =>
            /^https:\/\/[a-f0-9]{32}@o\d+\.ingest\.us\.sentry\.io\/\d+$/.test(
                dsn,
            ),
        ) ||
        app === core
    )
        throw new Error(
            "Official diagnostics require a full revision and distinct Sentry project DSNs.",
        );

    const digest = await applicationDigest(root);
    await writeFile(
        join(root, MANIFEST),
        JSON.stringify({ revision, app, core, digest }),
        { mode: 0o444, flag: "wx" },
    );
};

/** Disable diagnostics for ordinary builds, modified bundles and unreadable manifests without blocking startup. */
export const releaseEnvironment = async (root, env) => {
    const result = { ...env };
    delete result.STASH_SENTRY_APP_DSN;
    delete result.STASH_SENTRY_CORE_DSN;
    delete result.STASH_DIAGNOSTICS_REVISION;
    delete result.SENTRY_AUTH_TOKEN;

    try {
        const manifest = JSON.parse(
            await readFile(join(root, MANIFEST), "utf8"),
        );
        if (
            env.NODE_ENV !== "production" ||
            manifest.revision !== env.APP_COMMIT ||
            manifest.digest !== (await applicationDigest(root))
        )
            return result;

        result.STASH_SENTRY_APP_DSN = manifest.app;
        result.STASH_SENTRY_CORE_DSN = manifest.core;
        result.STASH_DIAGNOSTICS_REVISION = manifest.revision;
    } catch {
        // Local images intentionally contain no manifest
        return result;
    }

    return result;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
    await recordDiagnostics(process.cwd(), process.env);
