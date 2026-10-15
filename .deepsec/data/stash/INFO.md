# stash

## What this codebase does

This repository is a production-grade pnpm/Turbo monorepo for a self-hosted, comprehensive Australian personal finance and wealth management application stack. Its primary runtime is the `apps/web` Next.js App Router application, supported by shared authentication, database, security, design-system, observability, and SEO packages. The application stack is designed to run inside two compiled `node:22.23.2-alpine3.23` Docker containers (one for the `web` app, and another for the `api` app), and utilises Supabase as it's database backend.

- `apps/web` contains the main web application code, React rendering boundaries, and surface-level API route handlers.
- `apps/api` contains the authenticated API, cron runner and associated background jobs, and external data ingest routes.
- `packages/auth` centralizes server and browser authentication integration.
- `packages/database` provides the shared database client and runtime configuration.
- `packages/security` supplies cross-cutting request-security configuration.
- Confirmed ingress consists of Next.js HTTP handlers, the request proxy, rendered routes, and repository CLI scripts; no RPC, webhook, queue, cron, or agent-tool handler was identified.

## Auth shape

Authentication uses Auth.js/NextAuth conventions, with a public catch-all endpoint delegating protocol handling to the shared auth package. Authentication and authorization should be reviewed separately: a valid session must not automatically grant access to administrative or user-owned records.

- `apps/web/app/api/auth/[...nextauth]/route.ts` is the public Auth.js protocol endpoint and should export only the intended handlers.
- `packages/auth/index.ts` is the likely server-side authority for `auth`, handlers, sign-in, and sign-out behavior.
- `packages/auth/client.ts` exposes browser-safe session and sign-in primitives; server-only configuration must not cross this boundary.
- `apps/web/proxy.ts` performs request-boundary routing or session checks, but downstream handlers still require authorization.
- `apps/web/app/api/admin/settings/route.ts` requires an explicit administrative-role check in addition to session validation.

## Threat model

The principal attackers are anonymous web clients, authenticated users attempting horizontal or vertical privilege escalation, and malicious identity-provider responses or redirect parameters. Build and operator credentials are also sensitive because shared packages concentrate configuration.

- Test OAuth callback, redirect, state, CSRF, cookie, and account-linking behavior at the Auth.js catch-all route.
- Treat the admin settings route as a privilege-escalation target and verify authorization on every supported HTTP method.
- Trace user-controlled identifiers from handlers into shared database calls for cross-account access or unsafe mass assignment.
- Check whether proxy matchers omit alternate paths, encoded paths, API routes, or framework normalization cases.
- Review error, observability, and configuration paths for token, connection-string, session, or personal-data disclosure.

## Project-specific patterns to flag

Reviewers should follow imports into shared package entrypoints rather than judging route files in isolation. The small handlers may delegate most security-sensitive behavior to package-root modules.

- Next.js App Router handlers expose methods through named `GET`, `POST`, `PUT`, `PATCH`, or `DELETE` exports.
- Root-level package entrypoints such as `packages/auth/index.ts` and `packages/database/index.ts` concentrate privileged behavior.
- `keys.ts` modules are runtime configuration boundaries; verify server secrets cannot be bundled through client imports.
- `proxy.ts` is the Next.js request-interception boundary and should be reviewed together with route-local authorization.
- Database changes must remain synchronized with migrations, while administrative writes need narrow field allowlists.

## Known false-positives

Several patterns are expected in this stack and need contextual validation before being reported.

- The Auth.js catch-all route must be publicly reachable; public exposure alone is not an authentication bypass.
- Framework-generated OAuth state, nonce, and CSRF values may resemble application secrets without being static credentials.
- Prisma-style parameterized queries should not be reported as injection solely because variables reach query APIs.
- React Server Components use `.tsx` while executing on the server; server-side data access there is not automatically client exposure.
- Repository guidance describes optional workspace families that are absent from this checkout, so missing workers or packages are not security findings.
