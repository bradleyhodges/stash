# Database schema

`schema.ts` was introspected from the imported `stash` schema using Drizzle Kit.
Exports retain the database table name followed by `InStash`; column keys retain
their database spelling. Use these exports with `getDatabase()` from `client.ts`.
Drizzle and tagged SQL transactions share one postgres-js connection pool.

Use `queryRows`/`queryOne` for parameterized Drizzle SQL and supply an abort signal
when a request owns the query lifetime. Array and JSON parameters must use
`sql.param(value)`; do not pre-serialize JSON. Initialising Drizzle preserves
the shared pool's native serializers. Tagged writes can bind JavaScript date
arrays and `sql.json(value)` on the same pool as Drizzle queries. The pinned
postgres-js patch makes its cancellation transport promise observable. The
native query integration test covers cancellation and subsequent pool reuse.

Numeric columns and the `wealth_money` and `wealth_precision` domains retain
decimal strings. Dates and timestamps also retain strings. Convert amounts at an
explicit DTO boundary using the relevant domain's established precision rules.
Existing bigint fields use Drizzle's number mode to retain the current application
contract; consumers must stay within JavaScript's safe integer range.

To inspect an updated database, run `pnpm exec drizzle-kit pull` from this package.
Review the result before accepting it: introspection currently loses domain types
and defaults timestamp columns to Date objects. Restore string modes and typed
custom domains, and review bigint conversions. The RC generator's relation output
contains invalid composite-key references and is not used. Remove its generated
relations and incomplete migration snapshot after review; the complete initial
schema, including functions and domains, lives in `bootstrap/`.

Never apply a generated initial migration to an already imported database.
