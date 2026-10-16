# Docs development

Run `pnpm dev` from this directory. The app explicitly selects Next.js's Turbopack
compiler and Nextra's built-in MDX rules.

TypeScript is pinned to 5.9.3 here because Nextra 4.6.1's Twoslash dependency
uses the TypeScript compiler API (`ts.sys`), which TypeScript 7 no longer exports
from the package entry point. Other workspace apps can keep TypeScript 7.

The pnpm patch for `nextra-theme-docs@4.6.1` includes `children` when validating
layout props. The upstream layout removes it before validation even though its
schema requires it, preventing all docs pages from rendering. Recheck this
patch when upgrading Nextra.

Run `node --test tests/nextra-compatibility.test.mjs` to check the actual
Twoslash dependency selected for Nextra. For a development smoke test, load `/`
and `/budget/item/priority`; both should return HTTP 200.
