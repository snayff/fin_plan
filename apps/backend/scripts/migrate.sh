#!/bin/sh
# Applies pending Prisma migrations. Run by the compose `migrate` service,
# which builds the `migrate` target of apps/backend/Dockerfile.
set -e

# The runtime image ships without the Prisma CLI. Fail loudly rather than let
# bunx fetch whatever version the registry has today.
if [ ! -e node_modules/.bin/prisma ]; then
  echo "migrate.sh: Prisma CLI not found. Build the 'migrate' target of apps/backend/Dockerfile." >&2
  exit 1
fi

bunx prisma migrate deploy
