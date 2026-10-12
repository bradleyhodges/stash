# Prefixed resource identifiers

> For agentic workers: use subagent-driven-development for the isolated storage, transaction/budget, income/notification, and wealth/navigation slices. Work on master. Do not apply the live migration until its rehearsal and the application changes are ready.

**Goal:** Every user-visible resource has a local ULID; all application IDs in URLs and request/response bodies carry the resource prefix. Auth.js identities remain unchanged.

**Architecture:** Store raw ULIDs with `generate_ulid(NULL)::text` defaults. Move provider identifiers to `remote_id`, retaining scoped uniqueness for replay-safe imports. Explicit, typed boundary adapters convert known resource fields; they never infer entity kinds from arbitrary strings or property names. Shared parsing rejects bare, malformed, and wrong-resource identifiers. Public schema adapters decode, validate with the existing domain schema, and re-encode so browser validation cannot strip prefixes.

**Scope:** Accounts, transactions, categories, institutions, holdings/trades, property, vehicles, other assets, liabilities/payments, employment/employers/rentals, budgets/allocations/matching rules, goals, superannuation/contributions, dividends, valuations, snapshots, merchant records, income/transaction rules, Stripe connections/receipts, devices, notification deliveries and visible audit records. Internal queue identities and the five Auth.js tables are excluded. References from internal tables to changed resources still migrate.

## Stages

- [x] Add the shared ID parser, formatter, schemas and secure draft-ID generator; test roundtrips and rejection of raw, malformed and mismatched IDs.
- [x] Create and rehearse an atomic migration against a disposable database. Backfill new IDs and all relational/JSON references; preserve provider identities, amounts, icons, nicknames and record counts. Update projection triggers and provider upserts to match remote IDs while retaining local IDs.
- [x] Add typed public adapters for wealth, income, transactions, budget and notification/admin responses and commands, including source keys and nested references. Keep idempotency request UUIDs independent of resource IDs.
- [x] Change direct modal routes, image endpoints, filters, exports and draft creation to use the same prefixed contract. Verify server-rendered data cannot bypass serialization.
- [x] Run domain/component tests, type checks, builds and focused database integration tests. Independently review scope and correctness, then commit coherent stages.
- [x] Apply the rehearsed migration, regenerate database types and verify actual owned response DTOs and repeated provider imports. Check no Auth.js schema changes, no lost references and no bare local IDs in public data.

## Contract details

Prefixes follow resource names, including `account_`, `txn_`, `connection_`, `property_`, `rule_`, `matching_rule_`, `allocation_`, `merchant_`, `device_`, `notification_` and `audit_`. Both provider connection types use `connection_`. URLs retain their existing page paths. `/new` remains an explicit creation action, never an entity ID.

Budget source keys keep their discriminator, for example `budget:budget_01M4QMYT73B7FANB0FQAXJ26CM`; storage remains `budget:01M4QMYT73B7FANB0FQAXJ26CM`. New batch drafts use secure prefixed ULIDs so item ordering and linked matching rules can reference them before save. Ordinary inserts use the database default. Existing raw-ID bookmarks are rejected; the user explicitly requires prefixed inputs rather than a compatibility fallback.

The migration and application release form one coordinated cutover. No live partial schema rollout while the old ingestion code is running. Provider payloads and internal resource ledgers retain upstream identifiers. Public resource references use local prefixed identities; explicit remote-provider metadata is never accepted as a local resource identifier.

## Verification and cutover

The migration was applied on 12 October 2026 after both a synthetic populated regression and a rehearsal against a private backup. Its SHA-256 is `91782db12c6e4d62c19c5b4f05efa7fc78c3d41c26e259001e220498931124eb`.

Immediate live postflight preserved all 64 table counts and the five Auth.js tables' row fingerprints and schema metadata. All 40 affected entity tables have valid ULID IDs and generation defaults; foreign keys and polymorphic bank/Stripe assignment references remain valid. Generated database types were compared structurally with the live schema.

Validation completed:

- Web unit/API tests: 556 passed, one existing skipped. Component tests: 267 passed.
- API consumer tests: 34 Redbark and 16 Stripe passed. Category-reader tests: four passed.
- Web and API typechecks and `pnpm exec next build` passed for both applications.
- Thirteen database integration scripts passed: account nicknames, liability linking, budget allocations, notifications, income, transactions, transaction-rule conditions, budget matching, bulk budget editing, transaction categories, merchant rules, queues and Stripe. All fixtures rolled back; category and merchant schema tests used isolated local databases. Notification tests sent no messages.
- A read-only smoke check serialized live wealth, income, budget and matching state plus 20 modal records, inspecting 2,072 strings without finding bare local IDs.
- Browser verification confirmed `/budget#items`, prefixed transaction review URLs and direct reload into the transaction modal. Real bank imports refreshed all 13 accounts and existing transactions after migration; the verified transaction bookmark remained valid. Regression fixtures also check repeated bank/Stripe imports preserve local IDs.
- Scoped formatting and `git diff --check` passed.

The full database-package typecheck still reports pre-existing compilation-script references to absent `public_holiday` and `suburb` schema types; these tables were also absent from the pre-change generated types. Application typechecks and builds pass.

The migration intentionally rejects old unprefixed and provider-ID bookmarks. Existing deployed application instances must use these commits with the migrated schema.
