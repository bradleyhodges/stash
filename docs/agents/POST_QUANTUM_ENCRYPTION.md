# Post-quantum encryption for Stash and Stash Pro

## Backup and recovery

New encrypted archives use ML-KEM-1024 to establish an independent secret for each archive, then ChaCha20-Poly1305 to protect the complete compressed archive. The recovery credential remains the same 32 random bytes users already save. The instance derives the recipient locally from that credential and keeps both the credential and any derived private key out of Stash Pro. The archive contains the database dump and application encryption key, so only transfer checked, encrypted archives to Pro.

The v2 envelope is `STASHBK2` (8 ASCII bytes), ML-KEM-1024 encapsulation (1,568 bytes), nonce (12 bytes), ciphertext and authentication tag (16 bytes). The three header fields in that order are AEAD additional authenticated data. Both derivations use RFC 5869 HKDF-SHA-512 with an empty salt. Recipient seed derivation uses the 32 raw recovery key bytes and UTF-8 info `stash:backup:v2:ml-kem-1024:recipient` for 64 bytes. Payload-key derivation uses the raw KEM shared secret and UTF-8 info `stash:backup:v2:chacha20-poly1305:payload` for 32 bytes. The inner archive format is still 1.

Stash streams compressed bytes through encryption before writing an encrypted backup to its private staging directory. It encodes instance-key metadata in memory and seals the temporary PostgreSQL dump with ChaCha20-Poly1305 during encrypted capture. The staging key and authentication tag stay in memory, and the finished archive uses the user's recovery key. Stash counts the stored bytes and computes SHA-512 as it writes the archive, including its envelope.

Capture checks the native PostgreSQL dump against the restorable 64 GiB entry limit as it streams. Both the dump and the finished archive check available space against the same 64 MiB reserve used for extraction. If capture stops at a limit, previously completed backups stay available.

Recovery verifies the authentication tag against a private, anonymous copy. The source instance key stays in memory. Recovery seals the extracted PostgreSQL dump with a fresh ChaCha20-Poly1305 key in an anonymous file and streams it to `pg_restore` through standard input for validation and restore. Application and storage files stay inside the captured archive until recovery replays them into the private transaction workspace on each target filesystem. The file transaction installs those files only after the replay finishes successfully. [PostgreSQL restore input](https://www.postgresql.org/docs/18/app-pgrestore.html)

On Linux with descriptor paths, the native backup and restore processes inherit an unlinked libpq password file. Stash creates it on the container's memory filesystem when available and uses an unlinked file in the private workspace when shared memory is unavailable or full. Platforms without descriptor paths use a private temporary password file and remove it when the tool exits. [PostgreSQL password files](https://www.postgresql.org/docs/18/libpq-pgpass.html)

Stash Pro checks the archive's minimum length and leading bytes against the reserved format, then verifies its size, digest and immutable Storage object identity. The existing AES-256-GCM envelope and SHA-256 remote metadata remain readable. Stash Pro rejects new plaintext reservations, and a legacy client cannot replace a current post-quantum backup. Stash requires encryption when saving settings with remote backups enabled. If existing settings or environment overrides enable remote backups with encryption off, local backups can continue and remote uploads stay paused until encryption is enabled.

The hosted Pro bucket accepts archives up to 50 MiB. The reservation transaction checks the configured limit and rolls back if the archive is too large, leaving later uploads eligible. Stash records the reason in backup job history and keeps the encrypted archive available for local download and restore.

Stash enables encryption by default and leaves backup scheduling off until an administrator enables it. In Backups, administrators can download the recovery key or confirm they already have the current key before creating an encrypted backup or enabling its schedule. Confirmation applies to that key for the current visit. The server still requires a readable saved key for encrypted jobs.

ML-KEM follows [NIST FIPS 203](https://csrc.nist.gov/pubs/fips/203/final). ChaCha20-Poly1305 follows [RFC 8439](https://www.rfc-editor.org/rfc/rfc8439). Archive confidentiality depends on the 256-bit recovery secret as well as the chosen algorithms. Stash protects the secret by keeping it on the trusted restore side. Keep exported recovery keys separate from their archives.

New recovery key files are version 2. Their identifier is the first 32 bytes of SHA-512, encoded as 64 hex characters for the existing backup metadata field. Existing version 1 key files retain their SHA-256 identifier and remain valid. New recovery operations use SHA-512 for the browser's random ownership token, the database bindings and the private file-journal names. On restart Stash still reads existing SHA-256 journals and uses the recorded database commit state to complete or roll back recovery.

New archives omit the installation-local `application/pro` directory in both backup modes. Restore preserves the destination's Pro activation and ignores that directory in older archives.

Stash seals `backups/recovery.json` and `application/pro/state.json` with keys derived from the instance encryption key. Startup upgrades a valid plaintext recovery key even when backups are idle. A key that fails validation stays available for repair, and backup diagnostics record a fixed error code. If the saved key is unreadable, administrators can still list and download existing archives and restore them with the matching exported key. New encrypted backups require Stash to read the saved key. Encrypted backups and recovery-key downloads also retry sealing when they encounter a plaintext key. The Pro startup monitor seals plaintext activation state under the writer lock before contacting Pro. These changes preserve recovery keys, licence identities and activation credentials. The downloaded recovery key keeps its existing format and can open the archive on a different instance.

When restoring over an existing installation, keep the destination's instance encryption key to preserve access to its local recovery key and Pro activation. Stash rekeys the restored database credentials for that destination during restore.

## Crypto inventory

| Surface | Compatibility and scope |
| --- | --- |
| Application-managed sensitive fields | New writes use a versioned ChaCha20-Poly1305 envelope with a domain-separated HKDF-SHA-512 key. Stash upgrades stored instance, Stripe, and notification credentials in migration `0023`. Restore also reads AES-GCM credentials from older backups and rekeys them into the current format. |
| Setup, signup, password recovery and billing proofs | Application-issued proofs move to HMAC-SHA-512 or HS512. Readers honor compatible proofs already issued. |
| Stash Pro licence identity and API abuse controls | New hosted bearer digests, activation retry proofs, local product-key identifiers and sign-in limiter keys use SHA-512. Existing SHA-256 activations can still verify. A matching activation request upgrades the local identifier, and a successful retry upgrades both hosted digests in place. New installations derive their opaque version 1 fingerprint from the first 32 bytes of SHA-512. Existing installations continue sending the fingerprint they registered. |
| Stash Pro issue notifications | New queue entries use SHA-512 episode identities. The queue recognizes their earlier SHA-256 equivalents and keeps existing delivery IDs and per-device fan-out through an upgrade. |
| Application log paging | Log readers issue SHA-512 file identifiers. An open viewer can resume from a SHA-256 cursor and advance to the current format across log rotation. |
| Bundled merchant catalogue | Asset digests use SHA-512. New catalogue provenance uses the first 32 bytes of SHA-512 in the existing 64-character field. The earlier SHA-256 stamp still qualifies when it identifies the exact same catalogue, so the hash upgrade alone does not trigger transaction rematching. |
| Developer tool caches | Image optimization, formatting and Kumo snapshots use SHA-512 digests. Image optimization upgrades verified cache entries without recompressing the assets. Verified Kumo snapshots upgrade during offline reads. |
| Redbark API request limits | Provider cooldowns use SHA-512 fingerprints of the configured API key. Before the next provider request, the importer moves existing gates for that key under its lease. The later retry deadline and any pending discovery survive the move. |
| Redbark import jobs | Newly planned tasks use SHA-512 identities. Rediscovery of an existing request in an active cycle retains its task ID, checkpoint, and revision. |
| Recurring payment decisions | New decisions use a SHA-512 fingerprint of the owned account and payment group. Stash looks up earlier SHA-256 decisions for the same group and accepts requests from pages opened before the upgrade. |
| Transaction row anchors | Stash derives the row fragment from the connection, account and transaction IDs on the server using the first 32 bytes of SHA-512. Transaction review links continue to use their existing URLs. |
| Stash passwords and sessions | Password verification uses scrypt. Stash issues its NextAuth session cookies with ChaCha20-Poly1305 and a separate HKDF-SHA-512 key derived from `AUTH_SECRET`. An active AES-GCM cookie still authenticates and upgrades when the session refreshes. Both readers enforce the restore epoch. |
| Managed authentication | Supabase access tokens, OAuth, TOTP and browser WebAuthn/passkeys use their provider and protocol algorithms. |
| Web Push | The stored VAPID private key uses the versioned local credential envelope. Migration `0024` requires SHA-512 on new registrations while keeping existing devices readable. Repeat registration updates the original device record and preserves queued alerts. Fixed browser previews link to Stash for payment dates, amounts and account details. The Web Push wire protocol uses P-256 and AES-128-GCM. [Web Push encryption](https://www.rfc-editor.org/rfc/rfc8291) · [VAPID](https://www.rfc-editor.org/rfc/rfc8292) |
| Provider integrations and transport | Stripe webhook signatures, signed Storage URLs and the TLS connection depend on the provider endpoints and client negotiation. ML-KEM establishes a shared secret. It cannot replace an RSA or elliptic-curve signature, and archive encryption is independent of transport encryption. |
| Persistent checksums and content identifiers | New property-cover paths use the first 32 bytes of SHA-512 while reads accept the earlier owner directory. New hosted property valuation cache entries use SHA-512 keys and reads can use fresh legacy entries. Stash's startup page authorizes its inline assets with SHA-512 CSP hashes. Existing asset ETags keep their recorded formats. |
| Schema migration checksums | Migration `0027` verifies the existing ledger before recording SHA-512 digests of the installed SQL and its migration helpers. Later updates and restores require SHA-512 for archives with the upgraded ledger. Restore verifies SHA-256 only for archives made with an earlier schema. |
| Shared logo delivery | Stash asks the Pro Worker for a SHA-512 ETag and verifies both that tag and `Repr-Digest` when the Worker selects it. The edge cache keeps the validator variants distinct. Earlier Workers and edge cache entries still resolve using the v1 SHA-256 ETag. [HTTP digest fields](https://www.rfc-editor.org/rfc/rfc9530.html) |
| Hosted logo storage | Hosted migration `20261204140117_logo_cache_sha512` prepares SHA-512 storage and keeps both Worker generations compatible. Updated Workers submit and verify SHA-512. Older Workers can complete an active lease and read current images through the original SHA-256 contract. |
| Merchant-name aliases | Hosted migration `20261204141153_logo_alias_sha512` links SHA-512 aliases to the existing conflict records when the provider verifies the brand name. Both hash versions share each alias's conflict state. Stash prefers SHA-512 and supports the earlier contract during rollout. |
| Instance logo storage | Migration `0026` verifies the original checksum before deriving SHA-512 for saved artwork. Damaged cache entries expire and the normal refresh can replace them. PostgreSQL derives SHA-512 for new artwork and authenticated merchant and employer logo routes use it as the ETag. |

On 4 December 2026, the stock Node 24 container negotiated authenticated TLS 1.3 with `X25519MLKEM768` at the activation, entitlement, heartbeat, `usestash.net`, and Supabase public hosts. The negotiated cipher suite was `TLS_AES_256_GCM_SHA384`. Forced `SecP384r1MLKEM1024` probes failed at the Worker and Supabase hosts. These results describe the public TLS connections. Application archives use the v2 envelope above. [Cloudflare's published edge capabilities](https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/)

PCC has no defined control set in either repository. This change provides an application cryptography inventory and recoverable archive encryption. A compliance assessment requires a named baseline and evidence from the deployment, providers and key-management process.

## Rollout and verification

1. Verify ML-KEM-1024 key generation and encapsulation against NIST ACVP samples. Verify the envelope with a legacy AES fixture and an independent native ML-KEM reader. Exercise wrong keys, changed headers and tags, cancellation, archive limits, and restore staging cleanup.
2. Apply the Stash Pro migrations, then release its entitlement and heartbeat Workers and portal. Verify the readers before releasing the activation Worker so new SHA-512 licence credentials work at every endpoint. Keep both digest generations available for queued jobs and current backups.
3. Release the Stash instance update. Verify the next scheduled run reaches `complete`, appears as **Post-quantum encrypted** in Pro, downloads with SHA-512 metadata and restores on a disposable instance using the existing recovery key.
4. Preserve a pre-upgrade snapshot of the database, application data and local backup directory, plus the exported recovery key and instance encryption key. Restore that entire snapshot if rolling back the binary. Older releases cannot open v2 archives, encrypted activation state, encrypted recovery-key files or v2 database credentials and may reject backup listings with v2 records. Upgrade the restoring instance to read a post-quantum archive downloaded from Pro.

The Stash image upgrades both the web and core session readers together. If you run multiple Stash processes behind a load balancer, drain the old processes before routing sign-in, session refresh, or property-cover writes to the new release. Rolling back to an older image requires users with a new cookie to sign in again. Older images can read the pre-upgrade property covers when you restore the database and storage from the same snapshot.

Migration `0023` runs during Stash startup. It authenticates the stored credentials against their field and owner, then reseals their exact payload in one transaction using the existing instance key. A wrong key or mismatched credential rolls back the migration. Existing backup files retain their original encryption and remain readable for recovery.

### Local verification across both branches

The archive tests include ML-KEM-1024 group 3, case 51 from the NIST ACVP-Server `v1.1.0.43` key generation and encapsulation samples. The fixture keeps exact inputs and the expected 32-byte shared secret. It records SHA-512 digests of the longer expected key and ciphertext bytes. [Key generation sample](https://github.com/usnistgov/ACVP-Server/blob/975de31eb83d87039ec88934fdc47d8c312b892d/gen-val/json-files/ML-KEM-keyGen-FIPS203/internalProjection.json) · [Encapsulation sample](https://github.com/usnistgov/ACVP-Server/blob/975de31eb83d87039ec88934fdc47d8c312b892d/gen-val/json-files/ML-KEM-encapDecap-FIPS203/internalProjection.json)

Install both checkouts and start a fresh disposable PostgreSQL 18 cluster. Put the PostgreSQL 18 client tools on `PATH`, set `MIGRATION_DATABASE_URL` to the disposable cluster's `postgres` superuser using `127.0.0.1` or `[::1]` without query parameters, and set `STASH_PRO_CHECKOUT` to the absolute path to the Pro checkout. From Stash run:

```sh
pnpm --filter server exec tsx --conditions=react-server --test tests/recovery/restore.integration.ts
```

With `STASH_PRO_CHECKOUT` set, the test uses a real PostgreSQL dump, the Stash HTTP client, the Pro Worker handlers and the Pro migrations. It runs the RPCs as `service_role`, uploads the archive through a Storage fixture, and runs scheduled verification with a streaming SHA-512 sink. A corrupted upload must leave the verified archive current. Restore then uses the downloaded archive and receipt to check rollback, rekeying, restored files and the restored database. The fixture supplies Storage and digest adapters locally. The separate Pro native Worker suite exercises Cloudflare's `DigestStream`.

To exercise real PostgREST and Storage, use the Stash Pro `post-quantum-crypto` checkout containing `workers/pro-services/tests/backup-runtime.ts`. From that checkout run `pnpm --dir workers/pro-services install --frozen-lockfile`. Start a fresh, disposable local Supabase stack in a separate `supabase init` directory, keeping the PostgreSQL 18 cluster above for Stash. Use `supabase status` for the local project values and set these additional variables before running the same test:

| Variable | Value from the local stack |
| --- | --- |
| `STASH_PRO_SUPABASE_URL` | `API_URL` on numeric loopback |
| `STASH_PRO_SUPABASE_DB_URL` | `DB_URL` on numeric loopback |
| `STASH_PRO_SUPABASE_SERVICE_ROLE_KEY` | `SERVICE_ROLE_KEY` |

The test loads the Pro fixture and migrations into the local Supabase database, creates its private `stash_backup` bucket, and uses the real signing, upload, and download endpoints. Start with an empty stack for each run and dispose of it afterwards. This mode runs the activation, entitlement, and heartbeat Worker entry points in Wrangler's bundled workerd with their checked-in compatibility settings and native bindings for rate limits. The scheduled heartbeat handler verifies archives with the native streaming SHA-512 implementation.

Supabase Storage v1.98.8 returned the object `version` UUID on a successful upload and an HTTP 400 with a `Duplicate` receipt on a signed upload replay. The test exercises both responses. It makes the failed replacement's deletion job due in the disposable database, runs the heartbeat handler, and checks that the original verified archive is the only live object. Stash then downloads and restores it.

Set `STASH_PRO_TEST_NEAR_LIMIT=1` with the same disposable Supabase setup to exercise a real encrypted archive near the 50 MiB limit. The test includes a 49 MiB incompressible attachment, times capture, verified upload, download and restore, and checks the restored attachment's SHA-512 digest. The fixture invokes scheduled verification immediately and reports timings for the local services.
