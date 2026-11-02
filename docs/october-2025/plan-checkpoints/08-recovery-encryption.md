# Recovery encryption foundation

`@repo/crypto/encryption` now exports `createEncryption(hexKey)`, an explicit-key factory that never reads or changes environment variables. Each frozen codec owns its native key object. Source and destination codecs can coexist with the deployment codec. The existing root `@repo/crypto` import still validates `STASH_ENCRYPTION_KEY` eagerly, captures it at import time, and exports the same `encrypt`, `decrypt`, `DecryptionError`, and `MAX_PLAINTEXT_BYTES` APIs.

The format remains AES-256-GCM with a fresh 12-byte nonce, 16-byte authentication tag, canonical base64url components, and `v1.<nonce>.<tag>.<ciphertext>`. Cipher AAD remains exactly `@repo/crypto:v1:aes-256-gcm`; the 1 MiB UTF-8 plaintext limit and uniform decryption error remain unchanged. Per-field and per-owner binding is inside the authenticated JSON plaintext, rather than a separate per-row cipher AAD.

## Pure database-value transformation

`packages/database/recovery/credentials.ts` exports `createCredentialRekeyer(sourceCodec, destinationCodec)`. The returned function accepts a stored value and a typed location. It authenticates the original envelope, verifies the existing purpose and string value, and encrypts the exact original plaintext with the destination key. It does not reserialize JSON, normalize credential content, return plaintext, write database rows, log credentials, or change global keys. Null and empty database values remain unchanged; an encrypted empty string remains encrypted. Unknown locations, wrong keys, malformed JSON, tampering, owner/field swaps and encryption failures produce only `CredentialRekeyError` with code `credential_rekey_failed` and no retained cause.

The complete current database inventory is:

| Table and column | Location | Authenticated JSON purpose |
| --- | --- | --- |
| `stash.instance_config`: `stash_api_key`, `redbark_api_key`, `coinmarketcap_api_key`, `brandfetch_api_key`, `goldapi_api_key`, `openai_api_key`, `stash_pro_product_key`, `notify_email_resend_api_key`, `notify_sms_twilio_auth_token`, `notify_webpush_vapid_private_key` | `{ kind: "instance-config", key }` | `instance-config:<column>` |
| `stash.user_preferences.stripe_api_key` | `{ kind: "stripe", user: row.user }` | `stash:stripe:<user>` |
| `stash.notification_preference.discord_webhook` | `{ kind: "discord", user: row.user }` | `stash:notifications:discord:<user>` |
| `stash.push_subscription.subscription` | `{ kind: "push", user: row.user }` | `stash:notifications:push:<user>` |

Push credentials bind to the user, not the subscription ID. The helper leaves ownership, endpoint hashes, timestamps, and all noncredential fields to the caller. Provider-specific semantic validation remains in existing application readers. A test compares the explicit ten-column inventory with `secretConfigKeys` so a future secret classification requires updating recovery coverage.

Historical plaintext and `v1:`/`stash:v1:` encryption formats are deliberately rejected by this helper. Trusted migration code must handle historical schema formats separately with the correct original key; this stage does not claim compatibility with pre-feature backups. Applied `0003`/`0010` migration SQL, companion scripts, and checksum rules were not changed. Active Pro filesystem credentials, archive encryption, password hashes, session tokens, restore promotion, HTTP flows, and live data are outside this slice.

## Validation

- `pnpm --filter server exec tsx --conditions=react-server --test tests/recovery/encryption.test.ts tests/recovery/credentials.test.ts ../../packages/notifications/tests/secrets.test.ts`: 28 tests pass (26 new tests and two existing notification tests). Coverage includes independently constructed deployed-format envelopes, random nonces, Unicode/empty/max-sized plaintext, wrong keys, nonce/tag/body tampering, canonical encodings, bounded failures, all credential purposes, exact plaintext preservation, null/empty values, unknown locations and real Stripe/notification readers.
- Child-process tests import the explicit codec and rekey helper with encryption/database environment values absent, verify no environment mutation, and prove the existing deployment codec retains its import-time key independently. A separate child confirms root import still fails eagerly without its configured key.
- `pnpm --filter @repo/crypto typecheck` and `pnpm --filter server typecheck`: pass. The crypto tsconfig replaces removed TypeScript `baseUrl` with explicit Node ambient types; no dependency or lockfile change.
- `pnpm --filter server build` and `pnpm --filter server exec node --test tests/runtime.test.mjs`: pass, including the compiled core's native Node launch.
- `pnpm --filter server exec tsx --conditions=react-server --env-file=../../packages/database/.env --test --test-name-pattern='packaged migrations upgrade' tests/database.integration.ts`: passes against a disposable PostgreSQL database. Compiled migration code authenticates saved and legacy secrets and verifies repeated migration is unchanged. The fixture's obsolete fixed count of ten migrations now uses the installed trusted manifest length. The disposable database is removed by the test.
- Exact-file Biome and diff whitespace checks pass. Parent independently inspected the crypto diff, verified the production encryption inventory and reran all 26 new tests before approving this stage.

The foundation is ready for a separately reviewed recovery coordinator. It does not yet perform transactional row copying, key verification for archives with no encrypted database values, restore commit decisions, or restart recovery. No live application data was read or written by these helpers or tests.
