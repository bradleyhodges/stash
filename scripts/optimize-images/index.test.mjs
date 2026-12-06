import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
    mkdir,
    mkdtemp,
    readFile,
    rm,
    symlink,
    writeFile,
} from "node:fs/promises";
import { relative, resolve } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { isCandidate, optimizeFile, parseArgs } from "./index.mjs";

test("--only replaces default scopes and icon mode requires a scope", () => {
    const options = parseArgs([
        "--only",
        "packages/txn-merchant/icons",
        "--apple-icon",
    ]);
    assert.equal(options.appleIcon, true);
    assert.equal(
        isCandidate("packages/txn-merchant/icons/new.png", options.scopes),
        true,
    );
    assert.equal(
        isCandidate("apps/www/public/logo.png", options.scopes),
        false,
    );
    assert.throws(() => parseArgs(["--apple-icon"]), /requires/);
});

test("image candidates must name regular files through the worktree", async (t) => {
    const root = resolve(import.meta.dirname, "../..");
    const directory = await mkdtemp(resolve(import.meta.dirname, "fixture-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const images = resolve(directory, "images");
    await mkdir(images);
    await writeFile(resolve(images, "fixture.png"), "unchanged fixture");
    const alias = resolve(directory, "alias");
    await symlink(images, alias, "junction");
    await assert.rejects(
        optimizeFile(
            relative(root, resolve(alias, "fixture.png")),
            { files: {} },
            {},
        ),
        /must not be reached through a symbolic link/,
    );
});

test("icons are resized and stripped even if tiny; check is read-only and repeated runs are stable", async () => {
    const root = resolve(import.meta.dirname, "../..");
    const directory = await mkdtemp(resolve(import.meta.dirname, "fixture-"));
    try {
        for (const format of ["png", "jpeg", "webp"]) {
            const file = resolve(directory, `icon.${format}`);
            await sharp({
                create: {
                    width: 20,
                    height: 10,
                    channels: 4,
                    background: "#ff000080",
                },
            })
                .withMetadata()
                .toFormat(format)
                .toFile(file);
            const path = relative(root, file).replaceAll("\\", "/");
            const original = await readFile(file);
            const manifest = { files: {} };
            const options = parseArgs([
                "--only",
                relative(root, directory),
                "--apple-icon",
            ]);
            assert.equal(
                (
                    await optimizeFile(path, manifest, {
                        ...options,
                        check: true,
                    })
                ).status,
                "would-optimize",
            );
            assert.deepEqual(await readFile(file), original);
            assert.equal(
                (await optimizeFile(path, manifest, options)).status,
                "optimized",
            );
            const metadata = await sharp(file).metadata();
            assert.equal(metadata.width, 180);
            assert.equal(metadata.height, 180);
            for (const key of ["exif", "icc", "iptc", "xmp", "orientation"])
                assert.equal(metadata[key], undefined);
            if (format !== "jpeg") assert.equal(metadata.hasAlpha, true);
            const optimized = await readFile(file);
            const digest = createHash("sha512").update(optimized).digest("hex");
            assert.equal(manifest.files[path].hash, digest);

            const legacyHash = createHash("sha256")
                .update(optimized)
                .digest("hex");
            manifest.files[path].hash = legacyHash;
            assert.equal(
                (
                    await optimizeFile(path, manifest, {
                        ...options,
                        check: true,
                    })
                ).status,
                "cached",
            );
            assert.equal(manifest.files[path].hash, legacyHash);
            assert.equal(
                (await optimizeFile(path, manifest, options)).status,
                "cached",
            );
            assert.equal(manifest.files[path].hash, digest);
            assert.deepEqual(await readFile(file), optimized);
        }
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
