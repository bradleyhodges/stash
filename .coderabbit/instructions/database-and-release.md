---
id: database-and-release
name: Database and release compatibility
paths:
    - "packages/database/drizzle/**"
    - "packages/database/scripts/**"
    - "packages/setup/database/**"
    - "docker/**"
    - "Dockerfile"
    - "docker-compose.yaml"
    - ".github/workflows/**"
    - "release-notes/**"
---

- Compare fresh installs and upgrades from existing data. Check migration order, backfills, constraints and the lock impact of schema changes.
- Review changes to container images, ports, persisted volumes and environment variables against the Compose example and the setup, backup and restore paths that consume them.
- Review workflow changes against the branch roles in `docs/agents/RELEASING.md`. Check that build inputs and Docker's pnpm pin track the versions used by the workspace.
