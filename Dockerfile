# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN npm install --global pnpm@12.14.0
COPY . .
RUN --mount=type=cache,id=stash-pnpm,target=/pnpm/store \
    mkdir -p .agents/skills \
    && pnpm install --frozen-lockfile --filter web... --filter server... --store-dir /pnpm/store

FROM dependencies AS builder
ARG APP_COMMIT
ENV NEXT_TELEMETRY_DISABLED=1
# Public URLs are resolved at runtime. Build credentials are inert and never enter the image configuration.
RUN test -n "$APP_COMMIT" || (echo "Set APP_COMMIT to the source Git revision" >&2; exit 1)
RUN STASH_SOURCE_COMMIT="$APP_COMMIT" pnpm --filter server build
RUN STASH_ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 \
    AUTH_SECRET=build-only-not-a-deployment-secret-000000 \
    DATABASE_URL=postgresql://build:build@127.0.0.1:1/build \
    pnpm --filter web exec next build
RUN --mount=type=cache,id=stash-pnpm,target=/pnpm/store \
    pnpm --filter server --prod deploy /core --store-dir /pnpm/store

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
# Use PostgreSQL's signed repository: Debian's default client cannot dump PostgreSQL 18.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && install -d /usr/share/postgresql-common/pgdg \
    && curl --fail --silent --show-error --location \
        https://www.postgresql.org/media/keys/ACCC4CF8.asc \
        -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
    && printf '%s\n' \
        'Types: deb' \
        'URIs: https://apt.postgresql.org/pub/repos/apt' \
        'Suites: bookworm-pgdg' \
        'Components: main' \
        'Signed-By: /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc' \
        > /etc/apt/sources.list.d/pgdg.sources \
    && apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client-18 \
    && apt-get purge -y --auto-remove curl \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=6350 HOST=0.0.0.0
ENV STASH_DATA_DIR=/data STASH_STORAGE_DIR=/data/storage
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone /app
COPY --from=builder --chown=node:node /app/apps/web/.next/static /app/apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public /app/apps/web/public
COPY --from=builder --chown=node:node /core/dist /app/apps/server/dist
COPY --from=builder --chown=node:node /core/node_modules /app/apps/server/node_modules
COPY --from=builder --chown=node:node /core/package.json /app/apps/server/package.json
COPY --chown=node:node docker/core-supervisor.mjs docker/healthcheck.mjs /app/docker/
RUN mkdir -p /data/storage /data/application /data/backups \
    && chown -R node:node /data
USER node
EXPOSE 6350
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 CMD ["node", "/app/docker/healthcheck.mjs"]
CMD ["node", "docker/core-supervisor.mjs"]
