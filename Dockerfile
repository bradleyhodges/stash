# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN npm install --global pnpm@12.12.0
COPY . .
RUN --mount=type=cache,id=stash-pnpm,target=/pnpm/store pnpm install --frozen-lockfile --filter web... --filter api... --filter @repo/database... --store-dir /pnpm/store
RUN node docker/package-cron.mjs /cron

FROM dependencies AS builder
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_WEB_URL=http://localhost:3000
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_WEB_URL=$NEXT_PUBLIC_WEB_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# Build validation uses inert values; deployment credentials enter only at runtime.
RUN cd apps/web && STASH_ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 AUTH_SECRET=build-only-not-a-deployment-secret-000000 DATABASE_URL=postgresql://build:build@127.0.0.1:1/build node node_modules/next/dist/bin/next build
RUN cd apps/api && STASH_ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000 AUTH_SECRET=build-only-not-a-deployment-secret-000000 DATABASE_URL=postgresql://build:build@127.0.0.1:1/build node node_modules/next/dist/bin/next build

# Version info comes last: APP_COMMIT changes every build, and every instruction after it misses the cache
ARG APP_VERSION=0.0.0
ARG APP_TAG=
ARG APP_COMMIT=
ARG APP_BUILD_DATE=
ARG CACHE_BUST

# Write build info to JSON file - can't be overridden by compose ENV vars
RUN echo "Build: ${APP_VERSION} (${APP_COMMIT}) - ${CACHE_BUST:-nocache}" && \
    printf '{"version":"%s","tag":"%s","commit":"%s","buildDate":"%s"}\n' \
      "${APP_VERSION}" "${APP_TAG}" "${APP_COMMIT}" "${APP_BUILD_DATE}" > /app/.build-info.json

ENV APP_VERSION=${APP_VERSION}
ENV APP_TAG=${APP_TAG}
ENV APP_COMMIT=${APP_COMMIT}
ENV APP_BUILD_DATE=${APP_BUILD_DATE}

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --chown=node:node docker/healthcheck.mjs /app/docker/healthcheck.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 CMD ["node", "/app/docker/healthcheck.mjs"]

FROM runtime AS web
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone /app
COPY --from=builder --chown=node:node /app/apps/web/.next/static /app/apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public /app/apps/web/public
USER root
RUN mkdir -p /data/storage && chown node:node /data/storage
USER node
ENV STASH_STORAGE_DIR=/data/storage
CMD ["node", "--enable-source-maps", "apps/web/server.js"]

FROM runtime AS api
COPY --from=builder --chown=node:node /app/apps/api/.next/standalone /app
COPY --from=builder --chown=node:node /app/apps/api/.next/static /app/apps/api/.next/static
COPY --from=builder --chown=node:node /app/apps/api/public /app/apps/api/public
COPY --from=dependencies --chown=node:node /cron /app/cron
COPY --chown=node:node apps/api/scripts/cron-worker.mjs /app/cron/scripts/cron-worker.mjs
COPY --chown=node:node apps/api/vercel.json /app/cron/vercel.json
COPY --chown=node:node docker/api-supervisor.mjs /app/docker/api-supervisor.mjs
ENV CRON_ORIGIN=http://127.0.0.1:3000
CMD ["node", "docker/api-supervisor.mjs"]

FROM dependencies AS migrate
ENV NODE_ENV=production
WORKDIR /app/packages/database
USER node
CMD ["node", "--import", "tsx", "--conditions=react-server", "scripts/migrate.ts"]
