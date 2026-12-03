---
id: web-and-core
name: Web and core boundaries
paths:
    - "apps/web/**"
    - "apps/server/src/**"
    - "packages/auth/**"
    - "packages/crypto/**"
    - "packages/network/**"
    - "packages/setup/**"
    - "packages/design-system/**"
---

- Review Next.js route handlers and server actions at the request boundary. Check that public endpoints are intentional, protected reads and mutations enforce owner access, and incoming data is validated using existing schemas.
- Check that secrets, provider tokens and account details stay out of client bundles, error responses and persistent logs.
- Keep setup, backups, maintenance and scheduled jobs in core. Check interruption and retry behaviour where changes cross the core and Next.js process boundary.
- For UI changes, prefer an existing design-system component and favour supported components over `packages/design-system/components/ui/legacy`.
