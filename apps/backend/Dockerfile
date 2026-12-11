# Production backend image. Build from the repo root:
#   docker build -f apps/backend/Dockerfile .
#
# Stages:
#   build    - the backend workspace's full install (dev deps included), with
#              the Prisma client generated and the schema engine fetched.
#   deps     - production dependencies only.
#   migrate  - one-shot `prisma migrate deploy` (the compose `migrate` service
#              builds this target). It carries the Prisma CLI, which the
#              runtime image does not.
#   runtime  - the default (last) stage, run by the compose `backend` service:
#              production deps, the generated client, the backend and shared
#              source, as a non-root user.
#
# Bun runs the TypeScript source directly (`bun src/server.ts`, as the `start`
# script does), and @finplan/shared resolves to its source through the "bun"
# export condition, so there is no compiled output to ship. Type checking and
# `tsc` builds run in CI.
#
# The Bun version must match "packageManager" in the root package.json
# (scripts/bun-version.test.ts checks it).
ARG BUN_IMAGE=oven/bun:1.4.5-alpine

# ── build ─────────────────────────────────────────────────────────────────────
FROM ${BUN_IMAGE} AS build
WORKDIR /workspace

# Manifests first so the install layer is cached until a dependency changes.
# Every workspace manifest is copied so the frozen-lockfile check sees the
# whole workspace; --filter then installs the backend's dependency tree only.
COPY package.json bun.lock ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages/shared/package.json ./packages/shared/

# --ignore-scripts: prisma generate runs as its own step below.
# NODE_ENV is overridden so dev deps (the Prisma CLI) install even if the
# build environment injects NODE_ENV=production.
RUN NODE_ENV=development bun install --frozen-lockfile --ignore-scripts --filter @finplan/backend

COPY apps/backend/prisma ./apps/backend/prisma/
COPY apps/backend/prisma.config.ts ./apps/backend/

# Generate the client, then stage it for the runtime image. With Bun's
# isolated linker the client is written next to @prisma/client in the store,
# whose directory name carries a hash that differs between installs.
# `prisma version` downloads the schema engine now, so the migrate image never
# fetches it at deploy time.
WORKDIR /workspace/apps/backend
RUN bunx prisma generate \
 && bunx prisma version \
 && set -- /workspace/node_modules/.bun/@prisma+client@*/node_modules/.prisma \
 && [ "$#" -eq 1 ] && [ -d "$1" ] \
 && cp -r "$1" /prisma-generated

# ── deps: production dependencies only ────────────────────────────────────────
FROM ${BUN_IMAGE} AS deps
WORKDIR /workspace

COPY package.json bun.lock ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages/shared/package.json ./packages/shared/

# --omit peer leaves out the Prisma CLI (an optional peer of @prisma/client)
# and its tooling; the runtime only needs the client.
RUN NODE_ENV=production bun install --frozen-lockfile --ignore-scripts --production --omit peer --filter @finplan/backend

COPY --from=build /prisma-generated /prisma-generated
RUN set -- /workspace/node_modules/.bun/@prisma+client@*/node_modules \
 && [ "$#" -eq 1 ] && [ -d "$1" ] \
 && cp -r /prisma-generated "$1/.prisma"

# ── shared base for the two final images ──────────────────────────────────────
FROM ${BUN_IMAGE} AS base
WORKDIR /workspace
ENV NODE_ENV=production
RUN addgroup -g 1001 finplan && adduser -D -u 1001 -G finplan finplan

# ── migrate ───────────────────────────────────────────────────────────────────
FROM base AS migrate
# Files stay root-owned: the app user can read them but not change them.
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/apps/backend/node_modules ./apps/backend/node_modules
COPY package.json ./
COPY apps/backend/package.json apps/backend/prisma.config.ts ./apps/backend/
COPY apps/backend/prisma ./apps/backend/prisma/
COPY apps/backend/scripts/migrate.sh ./apps/backend/scripts/
WORKDIR /workspace/apps/backend
# Strip CRLF in case the build context came from a Windows checkout.
RUN sed -i 's/\r$//' scripts/migrate.sh
USER finplan
CMD ["sh", "scripts/migrate.sh"]

# ── runtime (default target) ──────────────────────────────────────────────────
FROM base AS runtime
COPY --from=deps /workspace/node_modules ./node_modules
COPY --from=deps /workspace/apps/backend/node_modules ./apps/backend/node_modules
COPY --from=deps /workspace/packages/shared/node_modules ./packages/shared/node_modules
COPY package.json tsconfig.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/shared/src ./packages/shared/src/
COPY apps/backend/package.json apps/backend/tsconfig.json ./apps/backend/
COPY apps/backend/src ./apps/backend/src/
WORKDIR /workspace/apps/backend
USER finplan

EXPOSE 3001

CMD ["bun", "src/server.ts"]
