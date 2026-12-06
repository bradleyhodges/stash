import { createHash } from "node:crypto";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROPERTY_PHOTO_MAX_BYTES, propertyPhotoError } from "./property-cover";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    query: vi.fn(),
    storage: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: () => ({}) }));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<Record<string, unknown>>()),
    queryOne: mocks.query,
}));
vi.mock("@repo/database/storage/property-covers", () => ({
    propertyStorage: mocks.storage,
}));
vi.mock("./server", () => ({ reportWealthFailure: mocks.report }));
const { normalizePropertyPhoto, readPropertyPhoto } = await import(
    "./property-cover-image"
);
const { readPropertyCover, savePropertyCover, removePropertyCover } =
    await import("./property-cover-server");
const homeId = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const image = () =>
    sharp({
        create: {
            width: 2000,
            height: 1400,
            channels: 3,
            background: "#acc1bd",
        },
    })
        .jpeg()
        .toBuffer();
const request = async () =>
    new Request(`https://stash.test/api/properties/property_${homeId}/cover`, {
        method: "PUT",
        headers: { "content-type": "image/jpeg" },
        body: new Uint8Array(await image()),
    });
const prefix = createHash("sha256")
    .update(JSON.stringify(["owner", homeId]))
    .digest("hex");
const oldPath = `${prefix}/b1d952fc-527b-467f-a6c3-ad08fe899bb2.webp`;
const currentPrefix = createHash("sha512")
    .update(JSON.stringify(["owner", homeId]))
    .digest("hex")
    .slice(0, 64);

function fixture(path: string | null = oldPath) {
    const query = mocks.query
        .mockReset()
        .mockResolvedValue({ id: homeId, cover_photo_path: path });
    const storage = {
        write: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
        read: vi.fn().mockResolvedValue(Buffer.from("photo")),
    };
    mocks.storage.mockReturnValue(storage);

    return { query, storage };
}
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.useRealTimers());

describe("photo validation", () => {
    it("stops stalled uploads at the read deadline and releases the stream", async () => {
        vi.useFakeTimers();
        const cancel = vi.fn();
        const stream = new ReadableStream<Uint8Array>({ cancel });
        const init: RequestInit & { duplex: string } = {
            method: "PUT",
            headers: { "content-type": "image/png" },
            body: stream,
            duplex: "half",
        };
        const pending = expect(
            readPropertyPhoto(new Request("https://stash.test", init)),
        ).rejects.toMatchObject({ status: 408 });
        await vi.advanceTimersByTimeAsync(30_000);
        await pending;
        expect(cancel).toHaveBeenCalledOnce();
        expect(stream.locked).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });
    it("cancels a pending body read when its client disconnects", async () => {
        vi.useFakeTimers();
        const abort = new AbortController();
        const cancel = vi.fn();
        const stream = new ReadableStream<Uint8Array>({ cancel });
        const init: RequestInit & { duplex: string } = {
            method: "PUT",
            headers: { "content-type": "image/png" },
            body: stream,
            duplex: "half",
            signal: abort.signal,
        };
        const pending = expect(
            readPropertyPhoto(new Request("https://stash.test", init)),
        ).rejects.toMatchObject({ status: 408 });
        abort.abort();
        await pending;
        expect(cancel).toHaveBeenCalledOnce();
        expect(stream.locked).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });
    it("bounds types and size in the picker", () => {
        expect(
            propertyPhotoError({ type: "image/svg+xml", size: 50 }),
        ).toContain("JPEG");
        expect(
            propertyPhotoError({
                type: "image/jpeg",
                size: PROPERTY_PHOTO_MAX_BYTES + 1,
            }),
        ).toContain("4 MB");
        expect(
            propertyPhotoError({ type: "image/webp", size: 100 }),
        ).toBeNull();
    });
    it("decodes pixels, resizes, auto-orients and removes metadata", async () => {
        const bytes = await sharp(await image())
            .withMetadata({ orientation: 6 })
            .jpeg()
            .toBuffer();
        const result = await normalizePropertyPhoto(bytes);
        const metadata = await sharp(result).metadata();
        expect(metadata.format).toBe("webp");
        expect(metadata.height).toBe(1200);
        expect(metadata.width).toBe(840);
        expect(metadata.exif).toBeUndefined();
        expect(metadata.orientation).toBeUndefined();
    });
    it("rejects forged types, corrupt images and enormous pixel dimensions", async () => {
        for (const input of [
            Buffer.from("not an image"),
            Buffer.from(
                '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
            ),
            await sharp({
                create: {
                    width: 6500,
                    height: 6500,
                    channels: 3,
                    background: "white",
                },
            })
                .png()
                .toBuffer(),
        ])
            await expect(normalizePropertyPhoto(input)).rejects.toMatchObject({
                status: 400,
            });
    });
    it("bounds streamed bodies with no content-length", async () => {
        const input = new Request("https://stash.test", {
            method: "PUT",
            headers: { "content-type": "image/png" },
            body: new Uint8Array(PROPERTY_PHOTO_MAX_BYTES + 1),
        });
        await expect(readPropertyPhoto(input)).rejects.toMatchObject({
            status: 413,
        });
        await expect(
            readPropertyPhoto(
                new Request("https://stash.test", {
                    method: "PUT",
                    headers: { "content-type": "image/svg+xml" },
                    body: "svg",
                }),
            ),
        ).rejects.toMatchObject({ status: 415 });
    });
    it("rejects oversized streams without waiting for source cleanup", async () => {
        vi.useFakeTimers();
        const cancel = vi.fn(() => new Promise<void>(() => undefined));
        const stream = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(
                    new Uint8Array(PROPERTY_PHOTO_MAX_BYTES + 1),
                );
            },
            cancel,
        });
        const init: RequestInit & { duplex: string } = {
            method: "PUT",
            headers: { "content-type": "image/png" },
            body: stream,
            duplex: "half",
        };
        let failure: unknown;
        const result = readPropertyPhoto(
            new Request("https://stash.test", init),
        ).catch((error: unknown) => {
            failure = error;
        });
        await vi.advanceTimersByTimeAsync(30_000);
        expect(failure).toMatchObject({ status: 413 });
        await result;
        expect(cancel).toHaveBeenCalledOnce();
        expect(stream.locked).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });
});

describe("private property covers", () => {
    it("reads covers in both owner directory formats", async () => {
        const currentPath = oldPath.replace(prefix, currentPrefix);
        for (const path of [oldPath, currentPath]) {
            const { storage } = fixture(path);
            const cover = await readPropertyCover("owner", homeId);
            expect(cover.type).toBe("image/webp");
            expect(storage.read).toHaveBeenCalledWith(path);
        }
    });

    it("checks ownership and active status before reading or accepting bytes", async () => {
        const { query, storage } = fixture();
        query.mockResolvedValue(null);
        await expect(readPropertyCover("other", homeId)).rejects.toMatchObject({
            status: 404,
        });
        await expect(
            savePropertyCover("other", homeId, await request()),
        ).rejects.toMatchObject({ status: 404 });
        await expect(
            removePropertyCover("other", homeId),
        ).rejects.toMatchObject({ status: 404 });
        const compiled = query.mock.calls[0][1].toQuery({
            escapeName: (name: string) => `"${name}"`,
            escapeParam: (index: number) => `$${index + 1}`,
            escapeString: (value: string) => `'${value}'`,
        });
        expect(compiled.sql).toContain('"user"=$2 and deleted_at is null');
        expect(compiled.params).toEqual([homeId, "other"]);
        expect(storage.write).not.toHaveBeenCalled();
        expect(storage.read).not.toHaveBeenCalled();
    });
    it("refuses a path copied from another owner's property", async () => {
        const { storage } = fixture(
            `${"f".repeat(64)}/b1d952fc-527b-467f-a6c3-ad08fe899bb2.webp`,
        );
        await expect(readPropertyCover("owner", homeId)).rejects.toThrow(
            "scope",
        );
        expect(storage.read).not.toHaveBeenCalled();
    });
    it("uploads a new object before switching and removing the previous cover", async () => {
        const { query, storage } = fixture();
        const result = await savePropertyCover(
            "owner",
            homeId,
            await request(),
        );
        const path = storage.write.mock.calls[0][0];
        expect(path).toMatch(new RegExp(`^${currentPrefix}/.+\\.webp$`));
        expect(JSON.stringify(query.mock.calls[1][1])).toContain(path);
        expect(JSON.stringify(query.mock.calls[1][1])).toContain(oldPath);
        expect(storage.remove).toHaveBeenCalledWith(oldPath);
        expect(result.coverPhotoUrl).toContain(
            `/api/properties/property_${homeId}/cover?v=`,
        );
        expect(storage.remove.mock.invocationCallOrder[0]).toBeGreaterThan(
            query.mock.invocationCallOrder[1],
        );
    });
    it("preserves the current cover if upload fails", async () => {
        const { query, storage } = fixture();
        storage.write.mockRejectedValue(new Error("storage unavailable"));
        await expect(
            savePropertyCover("owner", homeId, await request()),
        ).rejects.toThrow("upload");
        expect(query).toHaveBeenCalledTimes(1);
        expect(storage.remove).not.toHaveBeenCalledWith(oldPath);
    });
    it("rejects overlapping changes and discards only the unused new object", async () => {
        const { query, storage } = fixture();
        query
            .mockResolvedValueOnce({ id: homeId, cover_photo_path: oldPath })
            .mockResolvedValueOnce(null);
        await expect(
            savePropertyCover("owner", homeId, await request()),
        ).rejects.toMatchObject({ status: 409 });
        expect(storage.remove).toHaveBeenCalledWith(
            storage.write.mock.calls[0][0],
        );
        expect(storage.remove).not.toHaveBeenCalledWith(oldPath);
    });
    it("clears the reference before deleting and supports repeated removal", async () => {
        const { query, storage } = fixture();
        expect(await removePropertyCover("owner", homeId)).toEqual({
            coverPhotoUrl: null,
        });
        expect(query).toHaveBeenCalledTimes(2);
        expect(storage.remove).toHaveBeenCalledWith(oldPath);
        fixture(null);
        expect(await removePropertyCover("owner", homeId)).toEqual({
            coverPhotoUrl: null,
        });
    });
    it("keeps the new object when the write committed but its response failed", async () => {
        const { query, storage } = fixture();
        query
            .mockResolvedValueOnce({ id: homeId, cover_photo_path: oldPath })
            .mockRejectedValueOnce(new Error("timeout"))
            .mockImplementationOnce(async () => ({
                id: homeId,
                cover_photo_path: storage.write.mock.calls[0][0],
            }));
        const result = await savePropertyCover(
            "owner",
            homeId,
            await request(),
        );
        expect(result.coverPhotoUrl).toContain("/cover?v=");
        expect(storage.remove).toHaveBeenCalledWith(oldPath);
        expect(storage.remove).not.toHaveBeenCalledWith(
            storage.write.mock.calls[0][0],
        );
    });
    it("reports cleanup failures without hiding a successful save", async () => {
        const { storage } = fixture();
        storage.remove.mockRejectedValue(new Error("cleanup unavailable"));
        await savePropertyCover("owner", homeId, await request());
        expect(mocks.report).toHaveBeenCalledWith(
            "property_cover_cleanup",
            expect.anything(),
            expect.any(Object),
        );
    });
});
