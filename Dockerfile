# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

# Must match packageManager in package.json.
# renovate: datasource=npm depName=pnpm versioning=npm
ARG PNPM_VERSION=12.25.1

# Stash All-in-One (AIO) image
FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS dependencies

WORKDIR /app

# Set pnpm home and add it to PATH
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

# pnpm's install script is what puts its native binary in place. corepack never runs it,
# and npm 12 blocks it unless allowed, so both leave pnpm's shebang-less fallback shim instead.
ARG PNPM_VERSION=12.25.1
RUN npm install -g --allow-scripts=pnpm pnpm@${PNPM_VERSION}

# Copy source code and install dependencies
COPY . .
RUN --mount=type=cache,id=stash-pnpm,target=/pnpm/store \
    mkdir -p .agents/skills \
    && pnpm install --frozen-lockfile --filter web... --filter server... --store-dir /pnpm/store

# Build only production packages
RUN pnpm turbo run build --filter=@repo/shared

FROM dependencies AS builder
ARG STASH_RELEASE_MAPS=0
ARG APP_COMMIT=29af1c89
ENV NEXT_TELEMETRY_DISABLED=1

# Public URLs are resolved at runtime. Build credentials are inert and never enter the image configuration.
RUN test -n "$APP_COMMIT" || (echo "Set APP_COMMIT to the source Git revision" >&2; exit 1)
RUN STASH_SOURCE_COMMIT="$APP_COMMIT" pnpm --filter server build
RUN STASH_ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 \
    AUTH_SECRET=build-only-not-a-deployment-secret-000000 \
    DATABASE_URL=postgresql://build:build@127.0.0.1:1/build \
    pnpm --filter web exec next build
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN,required=false \
    if [ "$STASH_RELEASE_MAPS" = 1 ]; then node scripts/release/sourcemaps.mjs; fi
RUN --mount=type=cache,id=stash-pnpm,target=/pnpm/store \
    pnpm --filter server --prod deploy /core --store-dir /pnpm/store

FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS runtime
WORKDIR /app

# Install PostgreSQL 18 client and Tailscale from their official repositories. Tailscale installs in userspace networking, so
# no root is required for installation.
# renovate: datasource=deb depName=tailscale
ARG TAILSCALE_VERSION=1.106.4
RUN set -eu; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        gnupg \
        gosu \
        openssl \
        tzdata; \
    install -d /usr/share/postgresql-common/pgdg /usr/share/keyrings; \
    curl --fail --silent --show-error --location \
        https://www.postgresql.org/media/keys/ACCC4CF8.asc \
        -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc; \
    printf '%s\n' \
        'Types: deb' \
        'URIs: https://apt.postgresql.org/pub/repos/apt' \
        'Suites: trixie-pgdg' \
        'Components: main' \
        'Signed-By: /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc' \
        > /etc/apt/sources.list.d/pgdg.sources; \
    curl --fail --silent --show-error --location \
        https://pkgs.tailscale.com/stable/debian/trixie.noarmor.gpg \
        -o /usr/share/keyrings/tailscale-keyring.gpg; \
    printf '%s\n' \
        'deb [signed-by=/usr/share/keyrings/tailscale-keyring.gpg] https://pkgs.tailscale.com/stable/debian trixie main' \
        > /etc/apt/sources.list.d/tailscale.list; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
        postgresql-client-18 \
        "tailscale=${TAILSCALE_VERSION}"; \
    apt-get purge -y --auto-remove curl gnupg; \
    rm -rf /var/lib/apt/lists/*

# Set environment variables
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=6350 HOST=0.0.0.0
ENV STASH_DATA_DIR=/data STASH_STORAGE_DIR=/data/storage

# Copy built application and core server
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone /app
COPY --from=builder --chown=node:node /app/apps/web/.next/static /app/apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public /app/apps/web/public
COPY --from=builder --chown=node:node /core/dist /app/apps/server/dist
COPY --from=builder --chown=node:node /core/node_modules /app/apps/server/node_modules
COPY --from=builder --chown=node:node /core/package.json /app/apps/server/package.json
COPY --chown=node:node docker/core-supervisor.mjs docker/diagnostics.mjs docker/healthcheck.mjs /app/docker/
COPY docker/postgresql-openssl.cnf /app/docker/

# Copy the database initialization script
COPY docker/init-database.sh /docker-entrypoint-initdb.d/10-stash.sh

# Copy the entrypoint script
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod 755 /entrypoint.sh

# Create data directories and set ownership
RUN mkdir -p /data /data/storage /data/application /data/backups \
    && chown -R node:node /data \
    && install -d -m 0700 -o node -g node /logs

# Build arguments for version info
ARG APP_VERSION=0.9.0
ARG APP_TAG=alpha
ARG APP_COMMIT=29af1c89
ARG APP_BUILD_DATE=2026-12-14
ARG CACHE_BUST=1797247140

# Bind public ingestion keys to the exact JavaScript shipped by the official release
ARG STASH_RELEASE_MAPS=0
RUN --mount=type=secret,id=STASH_SENTRY_APP_DSN,env=STASH_SENTRY_APP_DSN \
    --mount=type=secret,id=STASH_SENTRY_CORE_DSN,env=STASH_SENTRY_CORE_DSN \
    if [ "$STASH_RELEASE_MAPS" = 1 ]; then node docker/diagnostics.mjs; fi

# Write build info to JSON file
RUN printf '{"version":"%s","tag":"%s","commit":"%s","buildDate":"%s"}\n' \
        "${APP_VERSION}" \
        "${APP_TAG}" \
        "${APP_COMMIT}" \
        "${APP_BUILD_DATE}" \
        > /app/.build-info.json \
    && chown node:node /app/.build-info.json \
    && chmod 644 /app/.build-info.json

# Environment defaults
ENV NODE_ENV=production \
    LOG_LEVEL=info \
    PORT=6350 \
    HOST=0.0.0.0 \
    TZ=UTC \
    STASH_DATA_DIR=/data \
    STASH_STORAGE_DIR=/data/storage \
    STASH_INSTANCE_URL=http://localhost:6350 \
    APP_VERSION=${APP_VERSION} \
    APP_TAG=${APP_TAG} \
    APP_COMMIT=${APP_COMMIT} \
    APP_BUILD_DATE=${APP_BUILD_DATE} \
    SENTRY_RELEASE=${APP_VERSION}-${APP_TAG} \
    SENTRY_ENVIRONMENT=production

# Expose only the core port
EXPOSE 6350

# Set stop signal and healthcheck
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
    CMD if [ "$(id -u)" = "0" ]; then \
            exec gosu node:node node /app/docker/healthcheck.mjs; \
        else \
            exec node /app/docker/healthcheck.mjs; \
        fi

# OCI image labels for container registries and tools like Renovate
LABEL org.opencontainers.image.source="https://github.com/bradleyhodges/stash" \
      org.opencontainers.image.url="https://github.com/bradleyhodges/stash" \
      org.opencontainers.image.title="Stash" \
      org.opencontainers.image.description="Personal finance and wealth management app (all-in-one)" \
      org.opencontainers.image.vendor="bradleyhodges" \
      org.opencontainers.image.licenses="AGPL-3.0" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${APP_COMMIT}" \
      org.opencontainers.image.created="${APP_BUILD_DATE}"

# Start the core supervisor
ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "docker/core-supervisor.mjs"]
