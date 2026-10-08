# Redbark v2 SDK design and implementation plan

Target: the published `2026-10-01.wattle` OpenAPI contract, retrieved 2026-10-08.

Use a checked-in contract and deterministic dependency-free generator for all schemas,
operation inputs, outputs, endpoint metadata, and named client methods. A handwritten
transport owns authentication, versioning, serialization, cancellation, a total request
deadline, bounded retries, error shaping, and lazy pagination. The package entry is
server-only; types have a separate entry with no runtime imports. Native fetch keeps
runtime overhead small and works in Next.js server components and route handlers.

Handwritten endpoint types would drift; a general runtime OpenAPI client would add a
dependency and ship the full schema. Generated types and compact endpoint metadata
provide coverage without either cost. Preserve the existing environment helper and
unrelated working-tree edits. Work on master as requested.

1. Snapshot the public OpenAPI document. Generate every component and operation,
   preserving required fields, nullable values, unions, arrays and dictionaries.
   Fail generation on unsupported schema constructs and support offline drift checks.
2. Implement typed named operations and generic request/requestWithResponse methods.
   Validate transport configuration and path/query arguments. Encode path segments,
   serialize bracket arrays, forbid redirects, and force no-store for authenticated data.
3. Add structured API/transport errors and response metadata without logging secrets.
   Retry GET and explicitly idempotent POST/DELETE only, with bounded backoff,
   Retry-After and cancellation. Keep the deadline active through body consumption.
4. Implement sequential async page/item iterators restricted to GET list operations.
   Validate pagination URLs against the original origin and resource path before sending
   credentials; bound traversal and reject loops. Do not prefetch unused pages.
5. Add mock-fetch regression tests for every endpoint, request serialization, retry
   safety, timeouts, cancellation, malformed responses and pagination boundaries.
   Add compile-time misuse tests and generation consistency checks.
6. Document usage, environment setup, endpoint coverage, operational defaults and
   limitations. Run package typecheck, tests and scoped formatting/lint. Commit only
   this package and its necessary lockfile change using Conventional Commits.

No live mutations are needed for validation. Real account integration requires a key
and remains distinct from contract and simulated transport validation.
