import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const report = vi.hoisted(() => vi.fn());
vi.mock("./server", () => ({ reportWealthFailure: report }));

/** Opt in against the configured project; only unique test-owned records and objects are touched. */
it.skipIf(process.env.PROPERTY_PHOTO_LIVE_TEST !== "1")(
    "uploads, reads, replaces and removes a private cover in real storage",
    async () => {
        process.loadEnvFile(".env");
        const { createSupabaseServiceClient, primativeCreateClient } =
            await import("@repo/database");
        const { readPropertyCover, savePropertyCover, removePropertyCover } =
            await import("./property-cover-server");
        const db = await createSupabaseServiceClient();
        const anon = primativeCreateClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
            process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
        );
        const user = `photo-test-${randomUUID()}`;
        const id = `photo-test-${randomUUID()}`;
        const email = `${user}@example.invalid`;
        const prefix = createHash("sha256")
            .update(JSON.stringify([user, id]))
            .digest("hex");
        const bucket = db.storage.from("property-covers");
        try {
            const createdUser = await db
                .from("User")
                .insert({ id: user, email, username: user });
            expect(createdUser.error).toBeNull();
            const property = await db.from("property").insert({
                id,
                user,
                name: "Disposable photo test",
                purchase_value: 0,
                current_value: 0,
            });
            expect(property.error).toBeNull();
            const image = await sharp({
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
                new Request(`https://stash.test/api/properties/${id}/cover`, {
                    method: "PUT",
                    headers: { "content-type": "image/png" },
                    body: new Uint8Array(image),
                });
            const first = await savePropertyCover(user, id, upload());
            expect(first.coverPhotoUrl).toContain(
                `/api/properties/${id}/cover`,
            );
            const path = `${prefix}/${new URL(first.coverPhotoUrl ?? "", "https://stash.test").searchParams.get("v")}`;
            expect(
                (
                    await sharp(
                        Buffer.from(
                            await (
                                await readPropertyCover(user, id)
                            ).arrayBuffer(),
                        ),
                    ).metadata()
                ).format,
            ).toBe("webp");
            await expect(
                readPropertyCover("another-owner", id),
            ).rejects.toMatchObject({ status: 404 });
            await expect(
                savePropertyCover("another-owner", id, upload()),
            ).rejects.toMatchObject({ status: 404 });
            expect(
                (await anon.storage.from("property-covers").download(path))
                    .error,
            ).not.toBeNull();
            const publicUrl = bucket.getPublicUrl(path).data.publicUrl;
            expect((await fetch(publicUrl)).ok).toBe(false);
            const second = await savePropertyCover(user, id, upload());
            expect(second.coverPhotoUrl).not.toBe(first.coverPhotoUrl);
            expect((await bucket.download(path)).error).not.toBeNull();
            expect((await bucket.list(prefix)).data).toHaveLength(1);
            expect(await removePropertyCover(user, id)).toEqual({
                coverPhotoUrl: null,
            });
            expect((await bucket.list(prefix)).data).toHaveLength(0);
            await expect(readPropertyCover(user, id)).rejects.toMatchObject({
                status: 404,
            });
            expect(report).not.toHaveBeenCalled();
        } finally {
            const listed = await bucket.list(prefix);
            const cleanupErrors: unknown[] = [listed.error];
            if (listed.data?.length) {
                const removed = await bucket.remove(
                    listed.data.map((item) => `${prefix}/${item.name}`),
                );
                cleanupErrors.push(removed.error);
            }
            const removedProperty = await db
                .from("property")
                .delete()
                .eq("id", id)
                .eq("user", user);
            const removedUser = await db
                .from("User")
                .delete()
                .eq("id", user)
                .eq("email", email);
            cleanupErrors.push(removedProperty.error, removedUser.error);
            expect(
                cleanupErrors.filter(Boolean),
                "Disposable photo fixture cleanup",
            ).toEqual([]);
        }
    },
    90_000,
);
