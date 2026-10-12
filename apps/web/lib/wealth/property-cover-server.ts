import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
    createSupabaseServiceClient,
    type SupabaseClient,
} from "@repo/database";
import { toPublicId } from "@repo/database/records/identifiers";
import { readPropertyPhoto } from "./property-cover-image";
import { WealthAccessError } from "./security";
import { reportWealthFailure } from "./server";

const bucket = "property-covers";
const scope = (user: string, id: string) =>
    createHash("sha256")
        .update(JSON.stringify([user, id]))
        .digest("hex");
const photoUrl = (id: string, path: string | null) =>
    path
        ? `/api/properties/${toPublicId("property", id)}/cover?v=${encodeURIComponent(path.split("/").pop() ?? "")}`
        : null;

async function database() {
    // Storage methods do not all expose AbortSignal; bound every underlying request.
    return createSupabaseServiceClient({
        fetch: (input, init) =>
            fetch(input, {
                ...init,
                signal: init?.signal
                    ? AbortSignal.any([
                          init.signal,
                          AbortSignal.timeout(15_000),
                      ])
                    : AbortSignal.timeout(15_000),
            }),
    });
}

async function ownedProperty(db: SupabaseClient, user: string, id: string) {
    if (!id || id.length > 128)
        throw new WealthAccessError("Property is unavailable", 404);
    const { data, error } = await db
        .from("property")
        .select("id,cover_photo_path")
        .eq("id", id)
        .eq("user", user)
        .is("deleted_at", null)
        .maybeSingle();
    if (error) throw new Error("property_cover_access_failed");
    if (!data) throw new WealthAccessError("Property is unavailable", 404);
    if (
        data.cover_photo_path &&
        !new RegExp(`^${scope(user, id)}/[0-9a-f-]{36}\\.webp$`).test(
            data.cover_photo_path,
        )
    )
        throw new Error("property_cover_scope_failed");
    return data;
}

async function cleanup(db: SupabaseClient, path: string | null) {
    if (!path) return;
    try {
        const { error } = await db.storage.from(bucket).remove([path]);
        if (error) reportWealthFailure("property_cover_cleanup");
    } catch {
        reportWealthFailure("property_cover_cleanup");
    }
}

/** Ownership is checked before downloading bytes; storage never has a public URL. */
export async function readPropertyCover(user: string, id: string) {
    const db = await database();
    const property = await ownedProperty(db, user, id);
    if (!property.cover_photo_path)
        throw new WealthAccessError("No cover photo", 404);
    const { data, error } = await db.storage
        .from(bucket)
        .download(property.cover_photo_path);
    if (error || !data) throw new Error("property_cover_download_failed");
    return data;
}

/** Compare-and-swap prevents overlapping editors from discarding another upload. */
async function replace(
    db: SupabaseClient,
    user: string,
    id: string,
    previous: string | null,
    next: string | null,
) {
    let update = db
        .from("property")
        .update({ cover_photo_path: next })
        .eq("id", id)
        .eq("user", user)
        .is("deleted_at", null);
    update =
        previous === null
            ? update.is("cover_photo_path", null)
            : update.eq("cover_photo_path", previous);
    const { data, error } = await update.select("id").maybeSingle();
    if (error) {
        // An interrupted response may follow a successful commit. Verify before deleting any bytes.
        const current = await ownedProperty(db, user, id);
        if (current.cover_photo_path === next) {
            await cleanup(db, previous);
            return;
        }
        await cleanup(db, next);
        throw new Error("property_cover_update_failed");
    }
    if (!data) {
        await cleanup(db, next);
        throw new WealthAccessError(
            "This property changed while saving. Refresh the page and try again.",
            409,
        );
    }
    await cleanup(db, previous);
}

export async function savePropertyCover(
    user: string,
    id: string,
    request: Request,
) {
    const db = await database();
    const property = await ownedProperty(db, user, id);
    const bytes = await readPropertyPhoto(request);
    const owner = scope(user, id);
    const path = `${owner}/${randomUUID()}.webp`;
    const { error } = await db.storage.from(bucket).upload(path, bytes, {
        contentType: "image/webp",
        cacheControl: "0",
        upsert: false,
    });
    if (error) {
        await cleanup(db, path);
        throw new Error("property_cover_upload_failed");
    }
    await replace(db, user, id, property.cover_photo_path, path);
    return { coverPhotoUrl: photoUrl(id, path) };
}

export async function removePropertyCover(user: string, id: string) {
    const db = await database();
    const property = await ownedProperty(db, user, id);
    if (property.cover_photo_path)
        await replace(db, user, id, property.cover_photo_path, null);
    return { coverPhotoUrl: null };
}
