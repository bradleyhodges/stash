# Prefixed resource identifiers

> For agentic workers: use subagent-driven-development for the isolated storage, transaction/budget, income/notification, and wealth/navigation slices. Work on master. Do not apply the live migration until its rehearsal and the application changes are ready.

**Goal:** Every user-visible resource has a local ULID; all application IDs in URLs and request/response bodies carry the resource prefix. Auth.js identities remain unchanged.

**Architecture:** Store raw ULIDs with `generate_ulid(NULL)::text` defaults. Move provider identifiers to `remote_id`, retaining scoped uniqueness for replay-safe imports. Explicit, typed boundary adapters convert known resource fields; they never infer entity kinds from arbitrary strings or property names. Shared parsing rejects bare, malformed, and wrong-resource identifiers. Public schema adapters decode, validate with the existing domain schema, and re-encode so browser validation cannot strip prefixes.

**Scope:** Accounts, transactions, categories, institutions, holdings/trades, property, vehicles, other assets, liabilities/payments, employment/employers/rentals, budgets/allocations/matching rules, goals, superannuation/contributions, dividends, valuations, snapshots, merchant records, income/transaction rules, Stripe connections/receipts, devices, notification deliveries and visible audit records. Internal queue identities and the five Auth.js tables are excluded. References from internal tables to changed resources still migrate.

## Stages

- [ ] Add the shared ID parser, formatter, schemas and secure draft-ID generator; test roundtrips and rejection of raw, malformed and mismatched IDs.
- [ ] Create and rehearse an atomic migration against a disposable database. Backfill new IDs and all relational/JSON references; preserve provider identities, amounts, icons, nicknames and record counts. Update projection triggers and provider upserts to match remote IDs while retaining local IDs.
- [ ] Add typed public adapters for wealth, income, transactions, budget and notification/admin responses and commands, including source keys and nested references. Keep idempotency request UUIDs independent of resource IDs.
- [ ] Change direct modal routes, image endpoints, filters, exports and draft creation to use the same prefixed contract. Verify server-rendered data cannot bypass serialization.
- [ ] Run domain/component tests, type checks, builds and focused database integration tests. Independently review scope and correctness, then commit coherent stages.
- [ ] Apply the rehearsed migration, regenerate database types and verify actual owned API responses and repeated provider imports. Check no Auth.js schema changes, no lost references and no bare local IDs in public data.

## Contract details

Prefixes follow resource names, including `account_`, `txn_`, `connection_`, `property_`, `rule_`, `matching_rule_`, `allocation_`, `merchant_`, `device_`, `notification_` and `audit_`. Both provider connection types use `connection_`. URLs retain their existing page paths. `/new` remains an explicit creation action, never an entity ID.

Budget source keys keep their discriminator, for example `budget:budget_01M4QMYT73B7FANB0FQAXJ26CM`; storage remains `budget:01M4QMYT73B7FANB0FQAXJ26CM`. New batch drafts use secure prefixed ULIDs so item ordering and linked matching rules can reference them before save. Ordinary inserts use the database default. Existing raw-ID bookmarks are rejected; the user explicitly requires prefixed inputs rather than a compatibility fallback.

The migration and application release form one coordinated cutover. No live partial schema rollout while the old ingestion code is running. Provider payloads and internal resource ledgers retain upstream identifiers; public DTOs expose local resource identities only.
