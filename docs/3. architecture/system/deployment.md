# Deployment Architecture

## Overview

Finplan deploys to a self-hosted Coolify instance via GitHub Actions. The deploy job is **currently disabled** (see [CI Workflow](#ci-workflow-ciyml-deploy-job) below); when enabled, it runs on push to `main` (the production branch) after the CI check jobs pass.

Concrete deployment values (server address, SSH user, internal service ports, webhook URLs, `authorized_keys` contents) are **not** stored in this repository — it is public. They live in the private deployment runbook alongside the other infrastructure credentials. Placeholders such as `<DEPLOY_USER>` below refer to entries in that runbook.

## The `main` Branch

`main` is the production branch: Coolify clones it on every deploy. (It replaced the old `production` branch in December 2026; before that, `main` had been renamed to `stage` in April 2026.) If the branch is missing, the deploy fails at `git clone` with exit code 128.

- `main` is a **protected branch** (classic protection plus the "Protect Main" ruleset) and must never be deleted. The repo has "automatically delete head branches" enabled, and only branch protection exempts a branch from it.
- **Never open a PR with `main` as its head branch** (e.g. to sync a release back into `stage`). Cut a temporary branch from it instead, so the temporary branch is what gets deleted on merge:

  ```bash
  git push origin origin/main:refs/heads/sync/main-to-stage
  ```

## Required Coolify Configuration

`docker-compose.yml` relies on settings that live in Coolify, not in the repo. Check them whenever the compose file changes how a service is routed or configured.

**Environment variables** (Coolify → application → Environment Variables):

| Variable                                           | Notes                                                                                                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                     | Used by `migrate`, `backend` and `backup`                                                                                                                                       |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`                 | Backend auth                                                                                                                                                                    |
| `COOKIE_SECRET`, `CSRF_SECRET`                     | Backend cookies / CSRF                                                                                                                                                          |
| `CORS_ORIGIN`                                      | Full origin including scheme, e.g. `https://example.com`                                                                                                                        |
| `FRONTEND_HOST`                                    | **Bare hostname** used in the frontend's Traefik `Host()` rule, e.g. `example.com` — no scheme, no trailing slash. If it is wrong or missing the proxy returns 503 for the site |
| `BACKUP_RETENTION_DAYS`, `BACKUP_INTERVAL_SECONDS` | Optional; defaults in `docker-compose.yml`                                                                                                                                      |
| `APP_URL`                                          | Optional. Public origin used in password-reset links; set it to the same value as `CORS_ORIGIN`. Unset, links point at `http://localhost:3000`                                  |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`              | Optional, all-or-nothing (a partial set stops the backend booting). Unset, password-reset email can't be sent                                                                   |
| `SMTP_PORT`, `FROM_EMAIL`                          | Optional; default `587` and the app's own `noreply@` address. Port `465` uses implicit TLS                                                                                      |
| `DATABASE_POOL_MAX`, `DATABASE_POOL_TIMEOUT_MS`    | Optional; default 10 connections and 10000 ms wait for a free connection                                                                                                        |

The optional backend variables are passed through as `${VAR:-}`, so an unset one reaches the container as an empty string. The backend treats an empty value as unset and applies its default (`config/env.ts`).

**Domains** (Coolify → application → Domains): the frontend domain's protocol and the proxy/TLS setup depend on how traffic reaches the host. The correct settings are recorded in the private deployment runbook — check it before changing domains, as the wrong protocol produces a redirect loop.

## Images

Every image builds with the repo root as its context, so the root `.dockerignore` is the only one that applies.

- **Backend** (`apps/backend/Dockerfile`) is multi-stage. A build stage installs the backend's dependency tree with `--frozen-lockfile`, generates the Prisma client and fetches the schema engine. Two final targets come from it, both running as the non-root `finplan` user over root-owned files:
  - `runtime` (the default, used by `backend`): production dependencies only, the generated client and the backend and shared source. Bun runs the TypeScript source directly. It has no Prisma CLI.
  - `migrate` (used by `migrate`): adds the Prisma CLI and runs `scripts/migrate.sh` (`prisma migrate deploy`). If the script finds no CLI it fails instead of downloading one.
- **Frontend** (`apps/frontend/Dockerfile`) builds with Bun and serves `dist` from the unprivileged nginx image (user `nginx`, port 3000).
- The Bun version in the Dockerfiles and CI comes from `packageManager` in the root `package.json`; `scripts/bun-version.test.ts` fails if they drift.

**Repo-relative bind mounts don't work.** Coolify builds from a clone inside its helper container, so a mount like `./some/path:/target` resolves to an empty directory on the host. Bake files into the image with a Dockerfile instead (see the `backup` service).

## Why SSH, Not Direct Webhook

Coolify's webhook API listens on an internal-only port that is firewalled from external access. GitHub Actions runners cannot reach it directly — a `curl --fail "$COOLIFY_WEBHOOK_URL"` call will time out with `curl: (28)`.

**Solution:** GitHub Actions SSHs into the server and runs the `curl` command from inside — where the webhook port is accessible via `localhost`.

```
Push to main
  → GitHub Actions (CI passes)
    → SSH into <DEPLOY_HOST> as <DEPLOY_USER>
      → curl the Coolify webhook on its internal port
        → Coolify deploys finplan
```

## Security Design

The deploy SSH key is restricted using a `command=` forced command in the deploy user's `authorized_keys`: the forced command is the single webhook `curl` invocation, combined with the standard lockdown options (`no-pty`, `no-port-forwarding`, `no-X11-forwarding`, `no-agent-forwarding`). The exact line is kept in the private runbook.

This means:

- The key **cannot open a shell** — it can only trigger the one specific curl command
- The Coolify deploy token lives only on the server, never in GitHub secrets
- Even if the private key leaks, an attacker can only trigger a Coolify redeploy

The server's SSH host key is stored in `COOLIFY_HOST_KEY` and written to `known_hosts` before connecting, preventing MITM attacks.

## GitHub Secrets

| Secret             | Purpose                                              |
| ------------------ | ---------------------------------------------------- |
| `DEPLOY_SSH_KEY`   | Private key (ed25519) for the restricted deploy user |
| `COOLIFY_HOST_KEY` | Server SSH host key line — written to `known_hosts`  |
| `DEPLOY_USER`      | SSH username for the deploy connection               |
| `DEPLOY_HOST`      | Server address for the deploy connection             |

## CI Workflow (`ci.yml` deploy job)

> **Currently disabled.** The job is set to `if: false` until the self-hosted runner in `docs/4. planning/_future/ci-self-hosted-runner/plan.md` lands. Re-enabling it means restoring the condition shown below.

```yaml
deploy:
  name: Deploy to Coolify
  runs-on: ubuntu-latest
  if: github.event_name == 'push' && github.ref == 'refs/heads/main'
  needs:
    [
      lint-and-typecheck,
      test,
      check-compile,
      security-audit,
      privacy-scan,
      frontend-perf-size,
      frontend-perf-lhci,
    ]
  environment: PROD

  steps:
    - name: Set up SSH
      run: |
        mkdir -p ~/.ssh
        echo "${{ secrets.DEPLOY_SSH_KEY }}" > ~/.ssh/deploy_key
        chmod 600 ~/.ssh/deploy_key
        echo "${{ secrets.COOLIFY_HOST_KEY }}" >> ~/.ssh/known_hosts

    - name: Trigger Coolify deploy
      run: ssh -i ~/.ssh/deploy_key -o ConnectTimeout=10 "${{ secrets.DEPLOY_USER }}@${{ secrets.DEPLOY_HOST }}"
```

When the job is re-enabled, the `needs:` list gates the deploy on every check job (lint/type-check, test, compile, dependency audit, privacy scan, bundle size and Lighthouse) — a direct push to `main` cannot deploy unless those jobs pass on that push.

## If You Need to Rotate the Key

1. Generate a new ed25519 keypair locally
2. SSH into the server and replace the relevant line in `~/.ssh/authorized_keys` (keep the `command=` prefix — only replace the key material; see the private runbook for the full line)
3. Update `DEPLOY_SSH_KEY` in GitHub secrets
4. Verify with a test push
