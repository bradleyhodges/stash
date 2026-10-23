# NextAuth request origin

NextAuth 4.24.15 reads its canonical origin from process-wide environment
variables. Stash stores that origin in instance configuration, so the patch adds
an optional, validated `AuthOptions.origin` for each request. The core uses it
before configuration checks, callback resolution, provider URLs, and cookies.
It accepts only an HTTP(S) origin without credentials, paths, queries, or fragments.

The patch includes the shipped JavaScript, TypeScript declarations, and source.
It is applied by pnpm's `patchedDependencies`, independently of root
`patch-package` patches. Revalidate `tests/origin.test.ts` when upgrading NextAuth.
