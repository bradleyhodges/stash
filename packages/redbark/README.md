# @repo/redbark

Server-only TypeScript SDK for every operation in Redbark API v2, release
`2026-10-01.wattle`. Includes 73 named schema types and 88 named methods, including
PATCH aliases. The checked-in [OpenAPI contract](./spec/openapi.json) was retrieved
from [Redbark](https://api.redbark.com/v2/openapi.json) on 2026-10-08.

## Next.js usage

Add `"@repo/redbark": "workspace:*"` to the consuming app's dependencies. The package
ships TypeScript source, following this monorepo's conventions. Next.js App Router
compiles workspace packages; for other setups use `transpilePackages: ["@repo/redbark"]`.
Do not externalize this source package. The SDK entry rejects Client Component imports.

```ts
// app/lib/redbark.ts — use from Server Components, Route Handlers or Server Actions
import "server-only";
import { RedbarkClient } from "@repo/redbark";
import { keys } from "@repo/redbark/keys";

export function getRedbark() {
    const env = keys();
    return new RedbarkClient({
        apiKey: env.REDBARK_API_KEY,
        baseUrl: env.REDBARK_API_BASE_URL,
    });
}
```

Set `REDBARK_API_KEY` in the server environment. The optional
`REDBARK_API_BASE_URL` defaults to `https://api.redbark.com/v2`; the environment
helper accepts only that origin and v2 path. Alternatively construct the client
with an explicit key and trusted HTTPS base URL, without the environment helper.
No environment variables are read at import time. Never use a `NEXT_PUBLIC_` key.

```ts
const redbark = getRedbark();
const account = await redbark.getMe();
const transactions = await redbark.listTransactions({
    query: { account: "acct_...", limit: 100, from: "2026-10-01" },
});
const transaction = await redbark.getTransaction({
    path: { id: "txn_fk_..." },
    query: { account: "acct_..." },
});
```

Authenticate and authorize your own callers before invoking this credentialed SDK.
Server Actions and Route Handlers must validate untrusted inputs and data ownership;
the SDK does not supply application authentication or turn methods into public actions.
Shape returned data for the viewer instead of passing entire account or secret responses.

## API coverage and types

See [all 88 methods](./API.md). Methods use camelCase operation names and preserve
the API's snake_case payloads. Inputs contain `path`, `query`, and `body` only where
documented. A second argument supplies cancellation, timeout and idempotency options.
Required parameters remain required in TypeScript. Query booleans are strings where
the contract specifies strings, e.g. `enabled: "false"`. Use `"include[]"` for includes;
other array filters serialize to bracket form automatically.

```ts
import type { Transaction, CreateSync, Input, Output, Schemas } from "@repo/redbark/types";

type TransactionQuery = Input<"list_transactions">["query"];
type TransactionPage = Output<"list_transactions">;
type BankAccount = Schemas["AccountItem"];
```

Every component schema has a named export; the error envelope is `RedbarkErrorBody`
to avoid shadowing JavaScript's `Error`. `Account` means the authenticated Redbark
account; `AccountItem` means a bank/brokerage account. Money stays in integer minor
units; dates stay strings, nullable fields stay nullable, and provider-defined
dictionaries remain `unknown` where the public contract does not define their shape.
The SDK does not guess extra provider fields or coerce money/dates.

For operation-driven code, `request("list_transactions", input, options)` has the
same typing as the named method. `requestWithResponse` adds diagnostics:

```ts
const { data, metadata } = await redbark.requestWithResponse("list_accounts");
// metadata.requestId, version, status, rateLimit, retryAfterMs,
// idempotencyKey and idempotentReplayed
```

## Pagination

```ts
for await (const transaction of redbark.iterate("list_transactions", {
    query: { account: "acct_...", limit: 100 },
}, { signal: AbortSignal.timeout(60_000), maxPages: 100 })) {
    // Process one item at a time; break stops further requests.
}

for await (const page of redbark.pages("list_accounts", { query: { limit: 100 } })) {
    // Process page.data, or retain page.next_page_url for an external checkpoint.
}
```

Iterators are lazy, sequential, and restricted to GET list operations. They follow
the returned URL without replaying original filters. Links must retain the original
HTTPS origin and resource path; credentials, fragments, loops, malformed envelopes,
and excessive pages are rejected. Default `maxPages` is 10,000. Deadlines apply per
page; use an outer AbortSignal to bound the entire walk. Lists are eventually consistent
on Redbark's side. The SDK does not deduplicate items or promise snapshot consistency.

## Mutations and retries

```ts
await redbark.updateSync({
    path: { id: "sync_..." },
    body: { enabled: false, metadata: { obsolete_key: null } },
}, { idempotencyKey: persistedActionId });
```

Persist a unique key for each business action and reuse it when retrying that action.
The SDK never invents a new key for a retry. Redbark retains idempotency state for
30 days and scopes keys to the credential. POST and DELETE are automatically retried
only with an explicit key. PATCH is never retried and rejects idempotency keys; prefer
the equivalent POST update method. GET is safe to retry without a key.

Retries cover network failures before a response, HTTP 429/500/502/503/504, and
`idempotency_key_in_use`. Authentication, validation, other conflicts, and definitive
424 failures are not retried. Malformed or interrupted successful responses are
surfaced for the caller to handle. Defaults:

| Option | Default | Behavior |
| --- | --- | --- |
| `timeoutMs` | 30,000 | Total request budget, including retries, waits and body reads |
| `maxRetries` | 2 | Additional attempts; allowed range 0–5 |
| `retryDelayMs` | 500 | Exponential full-jitter backoff |
| `maxRetryDelayMs` | 30,000 | Larger Retry-After values surface the HTTP error |
| `maxResponseBytes` | 16 MiB | Cap on decoded response bytes before JSON parsing |
| `apiVersion` | `2026-10-01.wattle` | Explicit version header on every request |

Retry-After supports seconds and HTTP dates and is never shortened. Caller aborts
cancel requests and retry waits. Fetch always uses `cache: "no-store"` and
`redirect: "error"`; credentials are never forwarded through redirects. There is
no implicit shared cache, eager prefetch, or automatic background job. Coordinate
concurrency across your application instances to respect Redbark's per-key limits.
`{ noStore: true }` additionally sends `Cache-Control: no-store` to Redbark for provider
refresh endpoints that support it. Inject `fetch` for tracing or controlled tests.

## Error handling

```ts
import { RedbarkApiError, RedbarkClientError } from "@repo/redbark";

try {
    await redbark.getMe();
} catch (error) {
    if (error instanceof RedbarkApiError) {
        // error.status, error.requestId, error.metadata.rateLimit,
        // error.error?.code / type / param / message
    } else if (error instanceof RedbarkClientError) {
        // configuration, validation, network, timeout, aborted,
        // invalid_response or pagination
    }
    throw error;
}
```

Error messages exclude response bodies and underlying fetch causes. API details
are available explicitly through `.error`; avoid logging them indiscriminately.
Non-JSON HTTP failures still preserve status and request ID. The SDK validates
configuration, documented path/query inputs, JSON serialization and list envelopes.
TypeScript response types are contract assertions, not full runtime schema validation;
Redbark validates mutation business rules and body constraints. Validate external
input in your application before constructing requests.

## Maintenance and validation

```sh
pnpm --filter @repo/redbark generate
pnpm --filter @repo/redbark generate:check
pnpm --filter @repo/redbark typecheck
pnpm --filter @repo/redbark test
pnpm --filter @repo/redbark test:next
pnpm --filter @repo/redbark lint
```

Generation is offline and deterministic using the checked-in contract and workspace
Biome. To update the API, replace `spec/openapi.json` with the official document,
regenerate, review the contract diff and run all checks. Unknown schema keywords
fail generation. Never update the default API version without reviewing changes.

Tests require Node 22.18+ (native TypeScript stripping); this workspace uses Node 24.
`test:next` uses the web app's installed Next.js and writes disposable fixtures under
ignored `.cache`. It builds Server Component and Route Handler invocations with mock
fetch, then verifies that a Client Component import fails. Tests use no API key or
live mutation. Live-account behavior requires separate integration verification.

References: [Redbark conventions](https://redbark.com/docs/api-reference/v2/overview),
[Next.js server/client boundaries](https://nextjs.org/docs/app/getting-started/server-and-client-components).
