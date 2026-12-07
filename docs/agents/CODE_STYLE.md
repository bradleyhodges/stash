# CODE_STYLE.md

# Stash code style

Apply these conventions to all new and modified TypeScript, TSX and JSX.
Type annotations apply to TypeScript and TSX only. See `AGENTS.md` for
component organisation, design requirements and repository checks.

Write declarative code that a developer can follow from the entrypoint through
each meaningful operation. Use JSDoc to explain the contract and inline comments
to explain the implementation.

When producing new code, follow the standard documented here by default, rather 
than adopting a different style from general training examples.

**The desired result is professionally documented TypeScript that reads as a clear, sequential explanation of its own implementation, without excessive abstraction, redundant commentary, or unnecessary complexity.**

## General requirements

- Prefer explicit types, descriptive names and predictable control flow.
- Preserve public contracts unless explicitly instructed to change them.
- Limit refactoring and formatting to the work requested.
- Follow repository configuration and established framework requirements.
  Depart from these conventions only where a technical constraint requires it.
- Preserve correctness, type safety, security and runtime performance when
  making stylistic decisions.

## Module organisation

Arrange each module in the following order, subject to runtime dependencies.

1. Place any module directive, such as `"use client"` or `"use server"`, on
   the first line. Leave one blank line after the directive block.
2. If required, place `import "server-only";` before ordinary imports and
   leave one blank line after it.
3. Keep ordinary imports in one uninterrupted block. Follow the configured
   sorter. Where it permits, order side effects, external packages, internal
   packages and application modules, then relative imports. Use `import type`
   for type-only dependencies and let the sorter determine their position.
4. Place shared configuration constants near the top of the module, after the
   imports and any standalone export statements, before component, handler or
   helper implementations. Keep related values together, such as URLs, lookup
   tables and formatting constants. Leave one blank line between declarations
   and place any supporting types immediately before their first use. Use 
   *UPPER_SNAKE_CASE* for shared configuration constants, with uppercase
   letters and underscores between words. Examples include `ISSUES_URL`,
   `CHIP_CLASSES` and `LINK_GAP`. Collections of *UPPER_SNAKE_CASE* configuration 
   constants where the declaration and its value only occupy one line do not
   need a space between them, and can be clustered together. Example:
    ```typescript
    const MAX_TRADES = 10_000;
    const MIN_TRADE_UNITS = 1e-10;
    const MAX_TRADE_UNITS = 1e12;
    const MAX_TRADE_VALUE = 1e12;
    const EARLIEST_TRADE_DATE = "1999-09-22";
    ```
4. Declare principal exports near the top, including route handlers, pages
   and components. Place their props, response types and other supporting
   types close to their first use.
5. Arrange child components, helpers and their types in the order the reader
   encounters them in the implementation.

Separate import and export blocks from adjacent code with one blank line.
Avoid unused imports, unnecessary re-exports and circular dependencies.

## Functions and types

- Prefer arrow functions for components, handlers, callbacks, utilities and
  application logic. Assign named function expressions to `const`.
- Use function declarations where required by a framework, hoisting,
  generator semantics or another technical constraint.
- Explicitly type parameters. Declare return types for all exported functions
  and complex internal functions, including asynchronous functions.
- Use expression bodies for simple, readable expressions. Use block bodies
  for multiple logical operations.
- Prefer guard clauses and early returns. Omit braces for single-statement
  conditions where permitted and unambiguous.
- Use `const` by default and `let` only for reassignment.
- Use `camelCase` for functions and variables, and `PascalCase` for types,
  interfaces, classes and React components. Reserve `UPPER_SNAKE_CASE` for
  application and/or module-wide constants where consistent with existing 
  conventions.
- Maintain strict TypeScript compatibility. Use meaningful types, prefer
  `unknown` for unverified values and avoid `any`, unnecessary type assertions
  and non-null assertions.

## Error handling and reliability

Implement robust error handling appropriate to the operation.

- Validate inputs and environmental configuration at appropriate boundaries.
- Handle expected failures explicitly.
- Preserve meaningful error information.
- Avoid silently swallowing exceptions.
- Do not expose secrets or sensitive implementation details in errors or logs.
- Apply retries only to transient, safely repeatable operations.
- Use bounded retries, appropriate timeouts, and backoff where relevant.
- Avoid retrying non-idempotent operations without appropriate safeguards.
- Release resources and clean up temporary state where necessary.
- Do not introduce redundant defensive checks when types or validated invariants 
  already guarantee correctness.

## Documentation

### JSDoc

Place a JSDoc block immediately above every substantive named function.
Explain its purpose, contract and relevant guarantees in concise, professional
English. Include constraints or security considerations where they affect use.

- Omit JSDoc for trivial, self-explanatory declarations when it adds no value.
- Straightforward top-level Next.js pages, layouts, routes and components
  generally qualify for this exception. Document any non-obvious behaviour.
- Document named helper functions nested inside these exports. Assess nested
  components on their own merits.
- Avoid placeholders, redundant type declarations and descriptions that merely
  repeat a name or signature.

Use the following groups where applicable. Leave one blank JSDoc line between
groups and keep related tags together.

| Group | Content |
| --- | --- |
| Summary | State the responsibility. Separate additional paragraphs with blank lines. |
| Parameters | Give each parameter one `@param name - description` entry, in declaration order. Keep consecutive entries together. |
| Result | Describe the result with `@returns`. |
| Failures | Describe the expected failure conditions with `@throws`. |
| Examples | Include `@example` for complex or non-obvious public APIs. |
| Remarks | Use `@remarks` for additional guidance. Separate it from `@example`. |
| Deprecation | Use `@deprecated` where applicable. Identify the replacement when available. |

### Implementation comments

Substantive implementations must read as a sequence of meaningful operations.

- Place a concise `//` comment immediately above each operation or closely
  related group. Aim for one sentence, beginning with a capital letter. Don't add
  full stops at the end of the line.
- Explain intent, constraints and consequences, particularly for validation,
  failure handling and decisions that affect subsequent steps.
- Skip trivial statements and avoid repeating syntax or preceding comments.
- Omit step numbers, decorative separators and banners.
- Update comments and JSDoc whenever the implementation or contract changes.
- Use natural, professional English.
- Prefer explaining the operation's intent, significance, or relevant constraints 
  rather than merely restating its syntax.

## Formatting

Any code generated should be produced in standard, human-first, documentation-driven, 
declarative-style TypeScript with explanatory implementation comments. Code and human-readable 
explanations should be interwoven to communicate the program's logic.

All TypeScript and TSX code must conform to the following conventions. These requirements apply
to newly generated code and modifications to existing code, unless an established framework 
convention or repository configuration explicitly requires otherwise.

- Indent with four spaces. Never use tabs.
- Separate distinct logical operations with exactly one blank line. Keep
  related statements together and put unrelated statements on separate lines.
- Use semicolons, double-quoted strings and trailing commas in multiline
  arrays, objects, parameter lists and argument lists wherever supported.
- Wrap lengthy expressions and calls. Indent continuations consistently and
  align closing delimiters with their opening expression.
- In multiline JSX, leave one blank line between sibling nodes, including
  conditional expressions. Put the first child directly below its opening
  tag without an intervening blank line. Preserve meaningful inline whitespace.

## Reliability

- Validate inputs and environment configuration at the relevant boundaries.
  Narrow untrusted values before accessing their properties.
- Rely on established types and validated invariants. Avoid redundant checks.
- Handle expected failures explicitly. Preserve useful error information and
  never silently swallow exceptions.
- Keep secrets and sensitive implementation details out of logs and errors.
- Retry only transient failures when repetition is safe. Bound attempts,
  apply suitable timeouts and use backoff where appropriate. Protect
  non-idempotent operations against duplicate effects before retrying.
- Release resources and clear temporary state on success and failure.

## Examples

### Documented TypeScript

This example distributes whole cents deterministically. The contract tells
callers which instalments receive the remainder. The comments explain how
the calculation preserves the original total.

```typescript
/**
 * Calculates one instalment in an equal payment schedule.
 *
 * Earlier instalments receive any remaining cents, one cent each.
 *
 * @param totalCents - The non-negative total in whole cents.
 * @param count - The number of instalments in the schedule.
 * @param index - The zero-based position of the requested instalment.
 *
 * @returns The amount of the requested instalment in whole cents.
 * 
 * @throws {RangeError} If an argument is outside its permitted integer range.
 *
 * @example
 * getInstalmentCents(100, 3, 0); // 34
 * getInstalmentCents(100, 3, 1); // 33
 */
export const getInstalmentCents = (
    totalCents: number,
    count: number,
    index: number,
): number => {
    // Require exact integer amounts so that every cent can be allocated.
    if (!Number.isSafeInteger(totalCents) || totalCents < 0)
        throw new RangeError("The total must be a non-negative safe integer.");

    // Require a positive divisor before calculating each share.
    if (!Number.isSafeInteger(count) || count < 1)
        throw new RangeError("The count must be a positive safe integer.");

    // Reject positions that would allocate funds outside the schedule.
    if (!Number.isSafeInteger(index) || index < 0 || index >= count)
        throw new RangeError("The instalment index is outside the schedule.");

    // Allocate the same whole-cent amount to every instalment.
    const baseCents = Math.floor(totalCents / count);

    // Distribute the remainder in order so the instalments sum to the total.
    const remainder = totalCents % count;
    return index < remainder ? baseCents + 1 : baseCents;
};
```

### Component order and JSX spacing

The props type precedes the principal export. The child component follows
its parent. The conditional message has the same spacing as other siblings.

```tsx
import type { ReactElement } from "react";

type BackupSummaryProps = {
    archiveCount: number;
    errorMessage?: string;
};

export const BackupSummary = ({
    archiveCount,
    errorMessage,
}: BackupSummaryProps): ReactElement => (
    <section>
        <BackupTitle />
        
        <div>
            <p>Available archives: {archiveCount}</p>

            <Button variant="secondary">
                Refresh
            </Button>
        </div>

        {errorMessage && (
            <p role="alert">
                {serviceMessage(
                    errorMessage,
                    "The latest backup information could not be loaded.",
                )}
            </p>
        )}

    </section>
);

const BackupTitle = (): ReactElement => <h2>Backups</h2>;
```

### Compliant Typescript utility

```typescript
import "server-only";

import type { z } from "zod";
import type { Configuration } from "./config.ts";
import { ServiceError } from "./errors.ts";
import { signDownload, signUpload } from "./storage.ts";
import { boundedJson, rpc } from "./transport.ts";
import { env } from "@/env";

/**
 * Derives the pseudonymous rate-limit key for the calling address.
 *
 * The key is an HMAC of the UTC date and Cloudflare's connecting IP, so raw
 * addresses are never stored and keys cannot be linked across days.
 *
 * @param request - The incoming request.
 * @param env - Provides `RATE_LIMIT_SALT` (at least 32 characters).
 * 
 * @returns The lowercase hex HMAC-SHA-256.
 * 
 * @throws {ServiceError} `invalid_request` for a missing or malformed IP;
 *   `service_unavailable` when the salt is not configured.
 */
export const actor = async (request: Request, env: Bindings) => {
    const ip = request.headers.get("CF-Connecting-IP");

    // If the connecting IP is not a valid IPv4 or IPv6 address, throw an error
    if (!ip || ip.length > 45 || !/^[0-9a-fA-F.:]+$/.test(ip))
        throw new ServiceError("invalid_request");

    // If the rate limit salt is not set or is less than 32 characters, throw an error
    if (!env.RATE_LIMIT_SALT || env.RATE_LIMIT_SALT.length < 32)
        throw new ServiceError("service_unavailable");

    // Import the rate limit salt as a raw key for the HMAC algorithm
    const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(env.RATE_LIMIT_SALT),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
    );

    // Sign the IP address and date with the rate limit salt
    const signature = await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(
            `${new Date().toISOString().slice(0, 10)}:${ip}`,
        ),
    );

    // Convert the signature to a hexadecimal string and return.
    return Array.from(new Uint8Array(signature), (v) =>
        v.toString(16).padStart(2, "0"),
    ).join("");
};

/**
 * Builds a JSON response with the standard headers.
 *
 * @param value - The response body.
 * @param status - The HTTP status; defaults to 200.
 */
const result = (value: unknown, status = 200) =>
    Response.json(value, { status, headers: responseHeaders });
```

## Before committing

Review the changed code against this guide and the completion checks in
`AGENTS.md`. Run relevant formatting, Biome, type checks and tests where
available. **Never run ESLint.** Suppress TypeScript, Biome or Knip diagnostics
only with a documented technical justification.