# Transaction merchant catalogue

Approved in chat on 2026-10-10. Implement on master.

## Contract

`packages/txn-merchant` owns reviewed YAML rules, same-basename raster icons,
a generated versioned catalogue, and a pure matcher. Contributions require only
a valid YAML rule and an optional icon; no separate examples file is required.
All conditions are AND. Description supports eq, contains, not_contains, regex;
amount supports eq, gt, gte, lt, lte; amount.currency supports eq and in; debit
is a boolean. Contains lists require every item. Currency in is membership.
Text normalizes NFKC and whitespace and ignores case unless explicitly configured.
Regex uses RE2 semantics with explicit i/m/s flags and bounded input/pattern sizes.
Amounts are nonnegative decimal major units, compared without floating-point math.
The Redbark adapter converts signed integer minor units using the ISO currency
exponent; negative values are debits, zero has no direction.

Missing required fields fail closed. Highest priority wins. Equal-priority matches
are ambiguous and fall back to providers. Empty conditions, unknown operators,
invalid metadata, unsupported regex syntax and malformed icons fail catalogue checks.

## Integration

Rules match transactions, never a sample descriptor representing a shared merchant.
Persist the evaluated catalogue hash and matched rule ID on each transaction.
Matching transactions link to a merchant keyed by rule ID; unmatched transactions
retain the existing shared merchant. Rule merchants store curated identity and
provenance. Bundled icon bytes use the existing private merchant_logo route/storage
and do not expire. Missing icons may use the existing Brandfetch logo stage when
the curated identity has a domain. OpenAI never identifies a rule merchant.

Evaluate imported transaction pages in the ingestion transaction. A bounded cron
pass rematches existing rows after a catalogue change, including rule removals.
Payload changes invalidate previous evaluations. Paid enrichment only claims
referenced merchants whose live transactions have all been evaluated with the
current catalogue. No provider key is needed to run catalogue matching.
Existing owner-scoped transaction and private-logo authorization remain in force.

## Distribution and validation

Build YAML and images into deterministic TypeScript modules; production does not
read YAML or fetch rules remotely. The catalogue hash covers normalized rules and
icon hashes. Keep the current three contributed rules/icons as seed content.
Use YAML only during development and RE2JS for safe portable runtime regex.
Ship contribution instructions, generated JSON Schema, matcher regression tests,
and CI checks for stale generated output. Test matching, hostile input, decimal
boundaries, conflicts, rematching, tenant isolation, lease fencing, and provider
precedence. Apply database migrations before deploying application changes.
