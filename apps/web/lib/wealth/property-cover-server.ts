import "server-only";

import { createHash, randomUUID } from "node:crypto";

import {
    type DatabaseClient,
    getDatabase,
} from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { propertyStorage } from "@repo/database/storage/property-covers";
import { toPublicId } from "@repo/shared/records/identifiers";

import { readPropertyPhoto } from "./property-cover-image";
import { WealthAccessError } from "./security";
import { reportWealthFailure } from "./server";

const coverPathPattern = /^([0-9a-f]{64})\/[0-9a-f-]{36}\.webp$/;

/** Derive the owner directory within the existing 32-byte storage key format. */
const scope = (
    user: string,
    id: string,
    algorithm: "sha256" | "sha512" = "sha512",
) =>
    createHash(algorithm)
        .update(JSON.stringify([user, id]))
        .digest("hex")
        .slice(0, 64);
const photoUrl = (id: string, path: string | null) =>
    path
        ? `/api/properties/${toPublicId("property", id)}/cover?v=${encodeURIComponent(path.split("/").pop() ?? "")}`
        : null;

async function ownedProperty(db: DatabaseClient, user: string, id: string) {
    if (!id || id.length > 128)
        throw new WealthAccessError("Property is unavailable", 404);
    const data = await queryOne<{
        id: string;
        cover_photo_path: string | null;
    }>(
        db,
        sql`select id, cover_photo_path from stash.property
            where id=${id} and "user"=${user} and deleted_at is null`,
        AbortSignal.timeout(10_000),
    );
    if (!data) throw new WealthAccessError("Property is unavailable", 404);
    if (data.cover_photo_path) {
        const owner = coverPathPattern.exec(data.cover_photo_path)?.[1];
        if (
            !owner ||
            (owner !== scope(user, id) && owner !== scope(user, id, "sha256"))
        )
            throw new Error("property_cover_scope_failed");
    }

    return data;
}

async function cleanup(path: string | null) {
    if (!path) return;
    try {
        await propertyStorage().remove(path);
    } catch (error) {
        reportWealthFailure("property_cover_cleanup", error, { path });
    }
}

/** Ownership is checked before downloading bytes; storage never has a public URL. */
export async function readPropertyCover(user: string, id: string) {
    const db = getDatabase();
    const property = await ownedProperty(db, user, id);
    if (!property.cover_photo_path)
        throw new WealthAccessError("No cover photo", 404);
    const bytes = await propertyStorage().read(property.cover_photo_path);

    return new Blob([new Uint8Array(bytes)], { type: "image/webp" });
}

/** Compare-and-swap prevents overlapping editors from discarding another upload. */
async function replace(
    db: DatabaseClient,
    user: string,
    id: string,
    previous: string | null,
    next: string | null,
) {
    let data: { id: string } | null;
    try {
        data = await queryOne<{ id: string }>(
            db,
            sql`update stash.property set cover_photo_path=${next}
                where id=${id} and "user"=${user} and deleted_at is null
                  and cover_photo_path is not distinct from ${previous}
                returning id`,
            AbortSignal.timeout(10_000),
        );
    } catch {
        // An interrupted response may follow a successful commit. Verify before deleting any bytes.
        const current = await ownedProperty(db, user, id);
        if (current.cover_photo_path === next) {
            await cleanup(previous);

            return;
        }
        await cleanup(next);
        throw new Error("property_cover_update_failed");
    }
    if (!data) {
        await cleanup(next);
        throw new WealthAccessError(
            "This property changed while saving. Refresh the page and try again.",
            409,
        );
    }
    await cleanup(previous);
}

export async function savePropertyCover(
    user: string,
    id: string,
    request: Request,
) {
    const db = getDatabase();
    const property = await ownedProperty(db, user, id);
    // Ownership must be established before reading the upload or starting image decoding.
    // react-doctor-disable-next-line server-sequential-independent-await
    const bytes = await readPropertyPhoto(request);
    const owner = scope(user, id);
    const path = `${owner}/${randomUUID()}.webp`;
    try {
        await propertyStorage().write(path, bytes);
    } catch {
        throw new Error("property_cover_upload_failed");
    }
    await replace(db, user, id, property.cover_photo_path, path);

    return { coverPhotoUrl: photoUrl(id, path) };
}

export async function removePropertyCover(user: string, id: string) {
    const db = getDatabase();
    const property = await ownedProperty(db, user, id);
    if (property.cover_photo_path)
        await replace(db, user, id, property.cover_photo_path, null);

    return { coverPhotoUrl: null };
}
