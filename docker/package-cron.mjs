import { cp, mkdir, readFile, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

// Copy the installed, lockfile-resolved dependency tree without a second install.
async function copyDependency(name, from, destination) {
    const resolve = createRequire(path.join(from, "package.json"));
    const manifest = await realpath(resolve.resolve(`${name}/package.json`));
    const source = path.dirname(manifest);
    const target = path.join(destination, "node_modules", name);
    await mkdir(path.dirname(target), { recursive: true });
    await cp(source, target, {
        recursive: true,
        filter: (file) =>
            !path
                .relative(source, file)
                .split(path.sep)
                .includes("node_modules"),
    });
    const metadata = JSON.parse(await readFile(manifest, "utf8"));
    for (const dependency of Object.keys(metadata.dependencies ?? {})) {
        await copyDependency(dependency, source, target);
    }
}
if (!process.argv[2]) throw new Error("Provide the cron output directory");
await copyDependency(
    "cron",
    path.resolve("apps/api"),
    path.resolve(process.argv[2]),
);
