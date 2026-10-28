# Local backup service progress

## Completed encryption helper

`apps/server/src/services/backups/archive-crypto.ts` streams a versioned AES-256-GCM envelope with a fresh 12-byte nonce, authenticated header, and 16-byte tag. Output is exclusive, private (0600), flushed, and removed on failure. Decrypted staging must not be used until full authentication succeeds. Cleanup failures remain observable even when cancellation also occurs.

Spec and security/quality review approved after fixing cancellation masking a failed plaintext cleanup. Nine tests cover binary/empty archives, nonce uniqueness, key/header/ciphertext/tag tampering, truncation, no-overwrite, pre-cancel/in-flight cancellation, missing input, and injected cleanup failure. Parent and reviewer ran the focused suite; parent typecheck and scoped Biome passed.

The complete service is not yet implemented. Remaining: streaming tar/compression and safe extraction, consistent PostgreSQL dump, persisted configuration/recovery key, atomic publication/last-five rotation, scheduler adapter, authorized list/create/download, restore workflow and documentation, remote integration.

Do not mark stage 03 complete based on the crypto helper alone. Recovery key must be separately downloadable and excluded from archive payloads. Restore must validate an archive completely before any database or application-data mutation.
