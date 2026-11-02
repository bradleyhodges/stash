# CODE_STYLE.md

## Code formatting

Any code generated should be produced in standard, human-first, documentation-driven, declarative-style TypeScript with explanatory implementation comments. Code and human-readable explanations should be interwoven to communicate the program's logic.

All TypeScript and TSX code must conform to the following conventions. These requirements apply to newly generated code and modifications to existing code, unless an established framework convention or repository configuration explicitly requires otherwise.

### General Principles

- Produce clean, professional, production-grade TypeScript with a consistent, highly readable presentation.
- Prioritise clarity, maintainability, explicitness, and predictable control flow over brevity or clever abstractions.
- Use a documented, narrative-style implementation, combining formal JSDoc documentation with concise, step-by-step explanatory comments.
- Structure implementations into visually distinct logical sections, separated by blank lines.
- Follow existing ESLint, TypeScript, and repository conventions where they do not conflict with these requirements.
- Never sacrifice correctness, type safety, security, or runtime performance solely to satisfy a stylistic preference.

### Function Declarations

- Prefer arrow function expressions assigned to const declarations over traditional function declarations.

```typescript
const calculateTotal = (amount: number, tax: number): number => {
    return amount + amount * tax;
};
```

For asynchronous operations:

```typescript
const fetchAccount = async (id: string): Promise<Account> => {
    const response = await fetch(`/api/accounts/${id}`);

    return response.json() as Promise<Account>;
};
```

- Use const for named function expressions.
- Prefer arrow functions for utilities, callbacks, handlers, and application logic.
- Explicitly type function parameters.
- Specify return types for exported functions and complex internal functions.
- Use concise arrow function bodies for genuinely simple, single-expression operations.
- Use block bodies for functions containing multiple logical operations.
- Retain traditional function declarations where required by frameworks, hoisting requirements, generator semantics, or other technical constraints.

### JSDoc Documentation

Every substantive named function must have a JSDoc documentation block immediately preceding its declaration.

Documentation must explain the function's purpose, contract, and relevant behavioural guarantees.

Include, where applicable:
- A concise summary of the function's responsibility.
- Additional paragraphs describing important behaviour, security considerations, or implementation constraints.
- `@param` entries describing each parameter.
- `@returns` describing the returned value.
- `@throws` documenting expected error conditions.
- `@example` for complex or non-obvious public APIs.
- `@remarks` or @deprecated where appropriate.

Do not generate placeholder JSDoc, redundant type declarations, or meaningless descriptions such as "Gets the value" or "Returns the result".

For short, obvious private callbacks, JSDoc may be omitted when it adds no meaningful documentation.

###  Narrative Implementation Comments

Use explanatory `//` comments throughout substantive implementations to describe each meaningful logical operation.

Comments should read as a coherent, step-by-step explanation of the algorithm.

Required conventions:
- Place comments immediately above the operation they describe.
- Prefer one concise sentence per logical operation.
- Use natural, professional English.
- Begin comments with a capital letter.
- Do not prefix comments with step numbers.
- Do not use decorative separators or ASCII banners.
- Do not repeat information already explained by an immediately preceding comment.
- Prefer explaining the operation's intent, significance, or relevant constraints rather than merely restating its syntax.
- Keep comments synchronised with the implementation whenever code changes.

#### Comment granularity:

Aim for one explanatory comment per meaningful operation or logical group of closely related operations.

Do not comment every individual expression, variable assignment, or trivial statement merely to satisfy a comment quota.

Comments must contribute to comprehension rather than create visual noise.

### Whitespace and Logical Separation

Use four spaces for indentation. Never use tabs.

Separate distinct logical operations with exactly one blank line.

Example:

```typescript
// Validate the supplied configuration
if (!config.enabled)
    throw new ServiceError("service_unavailable");

// Initialise the external service client
const client = new ServiceClient(config.credentials);

// Retrieve the requested resource
const resource = await client.get(resourceId);

// Return the normalised response
return normaliseResource(resource);
```

Additional formatting requirements:
- Use semicolons consistently.
- Use double quotes for strings.
- Use trailing commas in multiline arrays, objects, parameters, and arguments where syntactically supported.
- Prefer multiline formatting for lengthy expressions and function calls.
- Indent continuation lines consistently.
- Avoid unnecessary vertical whitespace within a single logical operation.
- Avoid compressing multiple unrelated statements onto one line.
- Keep closing parentheses and brackets aligned with their opening expression.

### TypeScript Conventions

- Prefer `type` imports for type-only dependencies.
- Use explicit, meaningful types rather than `any`.
- Prefer `unknown` when a value's type has not yet been established.
- Narrow and validate untrusted data before accessing its properties.
- Use `const` by default and `let` only when reassignment is necessary.
- Prefer descriptive camelCase identifiers for variables and functions.
- Use PascalCase for types, interfaces, classes, and React components.
- Use uppercase snake case for genuine application-wide constants where consistent with repository conventions.
- Avoid unnecessary type assertions and non-null assertions.
- Preserve strict TypeScript compatibility.
- Never suppress compiler, biome, or knip diagnostics without a documented, technically justified reason.

### Error Handling and Reliability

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
- Do not introduce redundant defensive checks when types or validated invariants already guarantee correctness.

Document important validation and failure-handling operations using narrative comments.

### Imports and Module Organisation

Organise imports consistently with the repository's configured import-sorting rules.

Prefer the following logical order where permitted:

- Module-level side-effect imports.
- External package imports.
- Internal package and application imports.
- Relative imports.
- Type-only imports, positioned according to the configured sorter.

Use `import type` for type-only dependencies.

Do not introduce unused imports, unnecessary re-exports, or circular dependencies.

### Code Generation and Modification Requirements

When generating or modifying TypeScript:

- Follow the established function declaration conventions.
- Add meaningful JSDoc to substantive named functions.
- Add narrative comments to meaningful implementation steps.
- Preserve four-space indentation and logical whitespace separation.
- Prefer guard clauses and straightforward control flow.
- Maintain strict type safety and robust error handling.
- Preserve existing public contracts unless explicitly instructed otherwise.
- Avoid unrelated refactoring or formatting changes.
- Ensure documentation remains accurate after modifications.
- Run the relevant formatting, linting, type-checking, and testing commands when available. Do not run eslint, ever.

**The desired result is professionally documented TypeScript that reads as a clear, sequential explanation of its own implementation, without excessive abstraction, redundant commentary, or unnecessary complexity.**

When producing new code, follow this standard by default rather than adopting a different style from general training examples.

### Example of compliant code:

```typescript
import "server-only";

import type { z } from "zod";
import type { Configuration } from "./config.ts";
import { ServiceError } from "./errors.ts";
import { signDownload, signUpload } from "./storage.ts";
import { boundedJson, rpc } from "./transport.ts";

/**
 * Builds a JSON response with the standard headers.
 *
 * @param value - The response body.
 * @param status - The HTTP status; defaults to 200.
 */
const result = (value: unknown, status = 200) =>
    Response.json(value, { status, headers: responseHeaders });

/**
 * Derives the pseudonymous rate-limit key for the calling address.
 *
 * The key is an HMAC of the UTC date and Cloudflare's connecting IP, so raw
 * addresses are never stored and keys cannot be linked across days.
 *
 * @param request - The incoming request.
 * @param env - Provides `RATE_LIMIT_SALT` (at least 32 characters).
 * @returns The lowercase hex HMAC-SHA-256.
 * @throws {ServiceError} `invalid_request` for a missing or malformed IP;
 *   `service_unavailable` when the salt is not configured.
 */
const actor = async (request: Request, env: Bindings) => {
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
```