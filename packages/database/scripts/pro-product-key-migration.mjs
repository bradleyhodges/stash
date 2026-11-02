const purpose = "instance-config:stash_pro_product_key";

/** Normalize only the legacy configuration key inside the runner's transaction. */
export async function migrateProProductKey(client) {
    const { rows } = await client.query(
        "SELECT stash_pro_product_key FROM stash.instance_config WHERE singleton FOR UPDATE",
    );
    const value = rows[0]?.stash_pro_product_key;
    if (value === null || value === undefined || value === "") return;
    if (typeof value !== "string" || value.length > 65_536)
        throw new Error("Saved Pro product key failed authentication");
    // Validate before the import: environment validators must not print secrets.
    if (!/^[\da-fA-F]{64}$/.test(process.env.STASH_ENCRYPTION_KEY ?? ""))
        throw new Error(
            "Pro product key migration requires STASH_ENCRYPTION_KEY",
        );
    const { encrypt, decrypt } = await import("@repo/crypto");
    if (/^v\d+[.:]/.test(value)) {
        try {
            const payload = JSON.parse(decrypt(value));
            if (
                !payload ||
                payload.purpose !== purpose ||
                typeof payload.value !== "string" ||
                payload.value.trim().length > 8192
            )
                throw new Error("Invalid credential");
        } catch {
            throw new Error("Saved Pro product key failed authentication");
        }

        return;
    }
    if (value.trim().length > 8192)
        throw new Error("Saved Pro product key failed authentication");
    await client.query(
        "UPDATE stash.instance_config SET stash_pro_product_key=$1 WHERE singleton",
        [encrypt(JSON.stringify({ purpose, value }))],
    );
}
