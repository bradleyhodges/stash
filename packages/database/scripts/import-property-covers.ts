import { config } from "dotenv";

import { getDatabase } from "../drizzle/client";
import { queryRows, sql } from "../drizzle/query";
import { createPropertyStorage } from "../storage/property-covers";
import { closeDatabase } from "../transaction";

/** One-time transfer of referenced private objects; never rewrites database paths. */
async function main() {
    config({ path: ".env", quiet: true });
    const source = process.env.SOURCE_SUPABASE_URL;
    const secret = process.env.SOURCE_SUPABASE_SECRET_KEY;
    const root = process.env.STASH_STORAGE_DIR;
    if (!source || !secret || !root)
        throw new Error("storage_import_configuration_missing");
    const origin = new URL(source);
    if (
        origin.protocol !== "https:" ||
        origin.username ||
        origin.password ||
        origin.pathname !== "/"
    ) {
        throw new Error("storage_import_source_invalid");
    }
    const storage = createPropertyStorage(root);
    const rows = await queryRows<{ path: string }>(
        getDatabase(),
        sql`
        select distinct cover_photo_path as path from stash.property where cover_photo_path is not null`,
    );
    let imported = 0;
    for (const { path } of rows) {
        try {
            await storage.read(path);
            continue;
        } catch (error) {
            if (
                !(
                    error instanceof Error &&
                    "code" in error &&
                    error.code === "ENOENT"
                )
            )
                throw error;
        }
        const response = await fetch(
            new URL(
                `/storage/v1/object/authenticated/property-covers/${path}`,
                origin,
            ),
            {
                headers: { apikey: secret, Authorization: `Bearer ${secret}` },
                signal: AbortSignal.timeout(30_000),
                redirect: "error",
            },
        );
        if (!response.ok || !response.body)
            throw new Error("storage_import_download_failed");
        const chunks: Uint8Array[] = [];
        let size = 0;
        for await (const chunk of response.body) {
            size += chunk.length;
            if (size > 2 * 1024 * 1024)
                throw new Error("storage_import_object_too_large");
            chunks.push(chunk);
        }
        const bytes = Buffer.concat(chunks);
        if (
            bytes.toString("ascii", 0, 4) !== "RIFF" ||
            bytes.toString("ascii", 8, 12) !== "WEBP"
        ) {
            throw new Error("storage_import_object_invalid");
        }
        await storage.write(path, bytes);
        imported++;
    }
    console.log(
        `Verified ${rows.length} property covers; imported ${imported}`,
    );
}

main()
    .catch(() => {
        console.error(
            "Property cover import failed; existing files and database paths were preserved",
        );
        process.exitCode = 1;
    })
    .finally(closeDatabase);
