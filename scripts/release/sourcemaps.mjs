import { execFileSync } from "node:child_process";
import { copyFile, readdir, unlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

/** Inject and upload from the complete build, then package the same instrumented JavaScript. */
export const prepareSourceMaps = async (web, core, revision, run) => {
    if (!/^[a-f0-9]{40}$/.test(revision))
        throw new Error("Source maps require a full Git revision.");

    const server = join(web, "server");
    const browser = join(web, "static");
    for (const [project, directory] of [
        ["stash-core", core],
        ["stash-app", server],
        ["stash-app", browser],
    ]) {
        run(project, ["sourcemap", "inject", directory]);
        run(project, [
            "sourcemap",
            "upload",
            directory,
            "--release",
            `${project}@${revision}`,
        ]);
    }

    // Next creates its standalone tree before debug ID injection and omits many server maps
    const packaged = join(
        web,
        "standalone",
        "apps/web",
        basename(web),
        "server",
    );
    for (const file of await readdir(packaged, { recursive: true }))
        if (/\.js(?:\.map)?$/.test(file))
            await copyFile(join(server, file), join(packaged, file));

    // Never serve maps containing source text through the public static asset handler
    for (const file of await readdir(browser, { recursive: true }))
        if (file.endsWith(".map")) await unlink(join(browser, file));
};

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    // Only the upload process receives the BuildKit secret
    const { SENTRY_AUTH_TOKEN, APP_COMMIT } = process.env;
    if (!SENTRY_AUTH_TOKEN)
        throw new Error("The release builder needs SENTRY_AUTH_TOKEN.");

    await prepareSourceMaps(
        "apps/web/.next",
        "apps/server/dist",
        APP_COMMIT,
        (project, args) =>
            execFileSync("apps/server/node_modules/.bin/sentry", args, {
                stdio: "inherit",
                env: {
                    PATH: process.env.PATH,
                    HOME: process.env.HOME,
                    CI: "true",
                    SENTRY_ORG: "stashlabs",
                    SENTRY_PROJECT: project,
                    ...(args[1] === "upload" && { SENTRY_AUTH_TOKEN }),
                },
            }),
    );
}
