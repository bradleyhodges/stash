const instanceFields = [
    "stash_api_key",
    "redbark_api_key",
    "coinmarketcap_api_key",
    "brandfetch_api_key",
    "goldapi_api_key",
    "openai_api_key",
    "stash_pro_product_key",
    "notify_email_resend_api_key",
    "notify_sms_twilio_auth_token",
    "notify_webpush_vapid_private_key",
];

const ownedFields = [
    {
        table: "notification_preference",
        key: "user",
        field: "discord_webhook",
        purpose: "stash:notifications:discord",
    },
    {
        table: "push_subscription",
        key: "id",
        field: "subscription",
        purpose: "stash:notifications:push",
    },
    {
        table: "user_preferences",
        key: "user",
        field: "stripe_api_key",
        purpose: "stash:stripe",
    },
];

/** Upgrade the version 1 envelopes in the owner's migration transaction. */
export const migrateCredentialCipher = async (client) => {
    let codec;

    /** Authenticate the original owner binding and preserve the exact UTF-8 payload. */
    const reseal = async (envelope, purpose) => {
        if (!codec) {
            const key = process.env.STASH_ENCRYPTION_KEY;
            if (!/^[a-fA-F0-9]{64}$/.test(key ?? ""))
                throw new Error(
                    "Credential cipher upgrade requires STASH_ENCRYPTION_KEY",
                );

            const { createEncryption } = await import(
                "@repo/crypto/encryption"
            );
            codec = createEncryption(key);
        }
        try {
            const plaintext = codec.decrypt(envelope);
            const payload = JSON.parse(plaintext);
            if (
                payload?.purpose !== purpose ||
                typeof payload.value !== "string"
            )
                throw new Error("Invalid credential binding");

            return codec.encrypt(plaintext);
        } catch {
            throw new Error("Stored credential could not be upgraded.");
        }
    };

    const {
        rows: [instance],
    } = await client.query(
        `SELECT ${instanceFields.join(",")} FROM stash.instance_config WHERE singleton`,
    );
    const legacyFields = instanceFields.filter((field) =>
        instance?.[field]?.startsWith("v1."),
    );
    if (legacyFields.length) {
        const sealed = [];
        for (const field of legacyFields)
            sealed.push(
                await reseal(instance[field], `instance-config:${field}`),
            );

        await client.query(
            `UPDATE stash.instance_config
             SET ${legacyFields.map((field, index) => `${field}=$${index + 1}`).join(",")}
             WHERE singleton`,
            sealed,
        );
    }

    // Identifiers come from the fixed migration inventory. Owner IDs and ciphertext stay parameterized.
    for (const { table, key, field, purpose } of ownedFields) {
        let after = null;
        for (;;) {
            const { rows } = await client.query(
                `SELECT "${key}" AS id,"user",${field} AS credential
                 FROM stash.${table}
                 WHERE ($1::text IS NULL OR "${key}">$1) AND ${field} LIKE 'v1.%'
                 ORDER BY "${key}" LIMIT 100`,
                [after],
            );
            if (!rows.length) break;

            const sealed = [];
            for (const row of rows)
                sealed.push(
                    await reseal(row.credential, `${purpose}:${row.user}`),
                );

            await client.query(
                `UPDATE stash.${table} AS target SET ${field}=source.credential
                 FROM unnest($1::text[], $2::text[]) AS source(id, credential)
                 WHERE target."${key}"=source.id`,
                [rows.map((row) => row.id), sealed],
            );
            after = rows.at(-1).id;
        }
    }
};
