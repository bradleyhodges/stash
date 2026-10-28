# Instance outbound networking

`configuredFetch(input, init?)` loads the effective instance settings and supplies
a private Undici dispatcher to Node's fetch. URLs, HTTP Host headers, TLS SNI and
certificate verification keep their original identity. No global dispatcher,
global DNS settings, or global fetch function is replaced.

The instance timeout is an absolute deadline covering connection, response headers,
redirects and streamed response bodies. A caller's earlier cancellation is retained,
including a signal inherited from a `Request`. Configuration loading has a separate
30-second ceiling. Callers should consume or cancel response bodies as usual.

For HTTPS SDKs such as `web-push`, use:

```ts
await withConfiguredHttpsAgent(
    ({ agent, timeout }) => sdk.send(payload, { agent, timeout }),
    callerSignal,
);
```

The timeout passed to the SDK is in milliseconds. Each operation owns a bounded
HTTPS agent. Completion, caller cancellation or timeout destroys that agent; it
cannot reopen sockets after the operation ends. The callback must return a promise
covering all its network work. The helper can stop sockets and its own wait, but
cannot cancel unrelated work performed by an SDK that ignores `signal`.

## DNS behavior

- System mode uses `dns.lookup`, preserving hosts-file entries, private names and
  OS split-DNS behavior. The OS does not expose response TTLs; cached system answers
  use 60 seconds, clamped by the configured minimum and maximum.
- Custom mode uses a private Node resolver containing only the selected server IPs.
  It never falls back to system or public DNS after failure. Private and single-label
  hostnames must be resolvable by those servers; OS hosts files and multicast DNS are
  not consulted in custom mode.
- IP literals and localhost names require no DNS query. IPv4-only mode queries A
  records and uses IPv4 resolver addresses; IPv6 literal destinations are rejected.
- Custom answers use the shortest returned DNS TTL, clamped by the settings.
  Minimum `0` allows TTL-zero records to remain uncached. Maximum `-1` adds no upper
  bound. Maximum `0` disables retention when the minimum is also `0`.
- Caching retains at most 1,024 hostname/family/hints entries using LRU eviction.
  Concurrent identical lookups are deduplicated even with caching disabled; at most
  256 distinct lookups may be pending. Errors are not cached.
- TTL applies to DNS answers used for new connections. Existing keep-alive sockets
  can remain reusable for up to 30 seconds.

## Resource lifecycle

Each settings snapshot owns its resolver and connection pools. A change affects
new operations atomically; existing requests, including redirects, drain under
their original snapshot. At most four old snapshots can drain concurrently; further
changes fail explicitly until capacity is available.

Fetch uses at most 64 origin pools, eight sockets per origin and 64 outstanding
requests per origin. Idle pools are evicted before opening new origins. HTTPS SDK
operations are limited to 64 per snapshot and eight sockets per operation. Capacity
errors are returned to callers for normal delivery/error handling.

Call `closeConfiguredNetwork()` on orderly process shutdown to reject new work,
drain active requests through their deadlines and release pools/resolvers. A closed
client cannot be restarted. Cleanup errors are surfaced by shutdown and subsequent
operations rather than silently discarded.

These settings apply only to callers using this package. Database drivers, SMTP,
browser requests, SDKs with their own transports, and Cloudflare Workers retain
their existing networking behavior.

Undici 8 is an explicit production dependency because Node's fetch accepts a
dispatcher but does not expose constructors for private pools and custom DNS.
The installed release requires Node 22.19 or newer. Its public `Dispatcher1Wrapper`
adapts Node's native fetch handlers to the current dispatcher callbacks, including
cancellation and backpressure. The bounded dispatcher preserves each handler's
receiver and releases request accounting once on completion, error, or upgrade.

Run `pnpm --filter @repo/network test` and `pnpm --filter @repo/network typecheck`.
Tests use local UDP DNS and HTTP servers without changing machine DNS or contacting
public services.
