# Production frontend image. Build from the repo root:
#   docker build -f apps/frontend/Dockerfile .
#
# The Bun version must match "packageManager" in the root package.json
# (scripts/bun-version.test.ts checks it).
ARG BUN_IMAGE=oven/bun:1.4.3-alpine

# -- Stage 1: Build ------------------------------------------------------------
FROM ${BUN_IMAGE} AS builder

WORKDIR /workspace

# Manifests first so the install layer is cached until a dependency changes.
# Every workspace manifest is copied so the frozen-lockfile check sees the
# whole workspace; --filter then installs the frontend's dependency tree only
# (the frontend and @finplan/shared).
COPY package.json bun.lock tsconfig.json ./
COPY apps/frontend/package.json ./apps/frontend/
COPY apps/backend/package.json ./apps/backend/
COPY packages/shared/package.json ./packages/shared/

# --ignore-scripts: nothing in the frontend tree needs a lifecycle script.
# NODE_ENV is overridden so dev deps (Vite, TypeScript) install even if the
# build environment injects NODE_ENV=production.
RUN NODE_ENV=development bun install --frozen-lockfile --ignore-scripts --filter @finplan/frontend

# Build shared first so tsc can resolve @finplan/shared types.
COPY packages/shared ./packages/shared/
WORKDIR /workspace/packages/shared
RUN bun run build

# Build -- runs `tsc && vite build`, output goes to /workspace/apps/frontend/dist
WORKDIR /workspace/apps/frontend
COPY apps/frontend/src ./src/
COPY apps/frontend/public ./public/
COPY apps/frontend/*.html ./
COPY apps/frontend/tsconfig*.json ./
COPY apps/frontend/*.config.* ./
RUN bun run build

# -- Stage 2: Serve ------------------------------------------------------------
# The unprivileged nginx image runs as the `nginx` user (uid 101), with its pid
# and temp files under /tmp. It listens on 3000 (nginx.conf), above 1024.
FROM nginxinc/nginx-unprivileged:alpine

# Root-owned and read-only to the nginx user.
COPY --from=builder /workspace/apps/frontend/dist /usr/share/nginx/html

# Replace default nginx config with ours (proxy rules + SPA fallback)
COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 3000
