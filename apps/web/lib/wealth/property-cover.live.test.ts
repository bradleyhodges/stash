import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import sharp from "sharp";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const report = vi.hoisted(() => vi.fn());
vi.mock("./server", () => ({ reportWealthFailure: report }));

/** Real PostgreSQL writes roll back; files live only in a unique temporary directory. */
it.skipIf(process.env.PROPERTY_PHOTO_LIVE_TEST !== "1")(
    "uploads, reads, replaces and removes a private cover with owner isolation",
    async () => {
        process.loadEnvFile(".env");
        const client = await import("@repo/database/drizzle/client");
        const { inTransaction, closeDatabase } = await import(
            "@repo/database/transaction"
        );
        const { readPropertyCover, savePropertyCover, removePropertyCover } =
            await import("./property-cover-server");
        const root = await mkdtemp(join(tmpdir(), "stash-photo-test-"));
        vi.stubEnv("STASH_STORAGE_DIR", root);
        const original = client.getDatabase();
        const done = new Error("rollback-photo-test");
        try {
            await expect(
                inTransaction(async (tx) => {
                    vi.spyOn(client, "getDatabase").mockReturnValue({
                        ...original,
                        $client: tx,
                    } as unknown as typeof original);
                    const user = `photo-test-${randomUUID()}`;
                    await tx`insert into stash."user" (id,email,username) values (${user},${`${user}@example.invalid`},${user})`;
                    const [property] = await tx<{ id: string }[]>`
                    insert into stash.property ("user",name,purchase_value,current_value)
                    values (${user},'Disposable photo test',0,0) returning id`;
                    const id = property.id;
                    const bytes = await sharp({
                        create: {
                            width: 80,
                            height: 50,
                            channels: 3,
                            background: "#acc1bd",
                        },
                    })
                        .png()
                        .toBuffer();
                    const upload = () =>
                        new Request("https://stash.test/cover", {
                            method: "PUT",
                            headers: { "content-type": "image/png" },
                            body: new Uint8Array(bytes),
                        });
                    const first = await savePropertyCover(user, id, upload());
                    expect(first.coverPhotoUrl).toContain("/cover?v=");
                    const image = await readPropertyCover(user, id);
                    expect(
                        (
                            await sharp(
                                Buffer.from(await image.arrayBuffer()),
                            ).metadata()
                        ).format,
                    ).toBe("webp");
                    await expect(
                        readPropertyCover("another-owner", id),
                    ).rejects.toMatchObject({ status: 404 });
                    await expect(
                        savePropertyCover("another-owner", id, upload()),
                    ).rejects.toMatchObject({ status: 404 });
                    await expect(
                        removePropertyCover("another-owner", id),
                    ).rejects.toMatchObject({ status: 404 });
                    const second = await savePropertyCover(user, id, upload());
                    expect(second.coverPhotoUrl).not.toBe(first.coverPhotoUrl);
                    const [scope] = await readdir(
                        join(root, "property-covers"),
                    );
                    expect(
                        await readdir(join(root, "property-covers", scope)),
                    ).toHaveLength(1);
                    expect(await removePropertyCover(user, id)).toEqual({
                        coverPhotoUrl: null,
                    });
                    expect(
                        await readdir(join(root, "property-covers", scope)),
                    ).toHaveLength(0);
                    await expect(
                        readPropertyCover(user, id),
                    ).rejects.toMatchObject({ status: 404 });
                    expect(report).not.toHaveBeenCalled();
                    throw done;
                }),
            ).rejects.toBe(done);
        } finally {
            vi.restoreAllMocks();
            vi.unstubAllEnvs();
            await closeDatabase();
            await rm(root, { recursive: true, force: true });
        }
    },
    90_000,
);
