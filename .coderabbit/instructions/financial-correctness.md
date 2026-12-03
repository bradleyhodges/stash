---
id: financial-correctness
name: Financial correctness
paths:
    - "apps/web/**"
    - "apps/server/src/**"
    - "packages/database/**"
    - "packages/shared/**"
---

- Trace changes to amounts and totals through storage, calculation and display. Check sign, currency, rounding, and consistency between details and aggregate totals.
- For date-based calculations, check inclusive boundaries, time zones and how recurring items behave at the end of a month.
- For imports, rules and recurring jobs, check that a retry or partial failure cannot duplicate records or silently lose user edits.
