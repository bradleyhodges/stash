# Shared contracts

This package owns browser-safe contracts used across the application and server:
domain DTOs, command validation schemas, identifiers, record links, and shared
constants. Import domain modules directly, for example:

```ts
import type { Liability } from "@repo/shared/wealth/types";
import { payeeCommandSchema } from "@repo/shared/payees/schemas";
```

Domain modules intentionally stay out of the root barrel to avoid export-name
collisions and loading unrelated validation schemas. They must not import the
database package, server-only modules, provider clients, or Node built-ins.

The database package owns queries, persistence models, migrations, provider
payload processing, and internal workflow state. Its former contract paths
re-export shared definitions for compatibility; new consumers should import
from shared directly. Loan calculation and snapshot construction remain in the
database package, while their output contracts live here.

Run the boundary and compatibility checks with `pnpm --filter @repo/shared test`.
