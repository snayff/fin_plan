# Docker Troubleshooting

All commands below target the dev stack. Use the root `bun run` scripts, or pass `-f docker-compose.dev.yml` to `docker compose`. A bare `docker compose` command reads `docker-compose.yml`, which is not the dev stack.

## Symptom: "column does not exist" after schema change

The backend container regenerates the Prisma client every time it starts. Its start command runs `bun install`, `prisma migrate deploy`, `prisma generate` and the seed before launching the server. A container that is already running keeps the client it generated at start-up, so it does not see a new schema.

**Fix:** restart the backend so the start command runs again.

```bash
docker compose -f docker-compose.dev.yml restart backend
```

If that doesn't help, run `bun run restart`.

**When this happens:**

- You pulled changes that include a schema update
- You switched branches with a different schema version
- You ran `bun run db:migrate`, but the running backend still errors on the new fields

## Symptom: port already in use on startup

```bash
# Find what's holding the port (Windows)
netstat -ano | findstr :3000
netstat -ano | findstr :3001
netstat -ano | findstr :5432

# Find what's holding the port (Mac/Linux)
lsof -i :3000
lsof -i :3001
lsof -i :5432
```

Kill the conflicting process, or stop a previous compose session with `bun run stop`.

## Symptom: hot reload stopped working

```bash
# Restart the affected service
docker compose -f docker-compose.dev.yml restart backend
docker compose -f docker-compose.dev.yml restart frontend
```

If that doesn't help, a full restart usually does: `bun run restart`.

## Symptom: nothing works after dependency changes

The `package.json` files are mounted into the containers, and each container runs `bun install` when it starts. A restart picks up new dependencies:

```bash
bun run restart
```

Rebuild the images (`bun run docker:build`) only when a Dockerfile changes.

## Nuclear option: full clean slate

Wipes all container data including the postgres volume — use only when everything else fails.

```bash
bun run docker:clean   # docker compose -f docker-compose.dev.yml down -v
bun run start
```

On start, the backend applies all migrations and runs the seed, so the database is ready again without extra steps.
