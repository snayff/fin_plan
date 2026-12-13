# Architecture Documentation

Entry point for all architecture and pattern docs. Start here.

## Rules, decisions and procedures

| Doc                                         | Read when                                                          |
| ------------------------------------------- | ------------------------------------------------------------------ |
| [rulebook.md](../rulebook.md)               | Before changing anything: the index of every rule and what to read |
| [where-things-go.md](../where-things-go.md) | Deciding where a new fact belongs                                  |
| [adr/INDEX.md](../adr/INDEX.md)             | Looking for why a rule or structure was chosen                     |
| [landing.md](../landing.md)                 | Merging a branch, releasing to `main`, or saving work in progress  |

## System Docs — what exists and why

| Doc                                                    | Read when                                                          |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| [architecture.md](architecture.md)                     | Understanding the stack, layering pattern, data model or contract  |
| [auth-session-lifecycle.md](auth-session-lifecycle.md) | Working on auth, sessions, or token refresh behaviour              |
| [authorisation-model.md](authorisation-model.md)       | Adding a route, or checking household membership, roles or scoping |
| [audit-logging.md](audit-logging.md)                   | Adding a mutation or an auditable event                            |
| [error-handling.md](error-handling.md)                 | Throwing or formatting API errors                                  |
| [type-safety-policy.md](type-safety-policy.md)         | Typing shared contracts, or tempted to reach for `any`             |
| [data-privacy.md](data-privacy.md)                     | Storing, logging or retaining personal data                        |
| [backup-recovery.md](backup-recovery.md)               | Taking or restoring a database backup                              |
| [deployment.md](deployment.md)                         | Working on CI/CD, or rotating deploy credentials                   |

## Testing — adding or understanding tests

| Doc                                                          | Read when                             |
| ------------------------------------------------------------ | ------------------------------------- |
| [testing/\_testing_readme.md](../testing/_testing_readme.md) | Adding tests or choosing a test layer |

## Pattern Docs — how to build new things

| Doc                                                           | Read when                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------- |
| [patterns/form-validation.md](../patterns/form-validation.md) | Building or reviewing any form that submits data                    |
| [patterns/performance.md](../patterns/performance.md)         | Building dashboard aggregates, caching, or reviewing query patterns |

## Troubleshooting

| Doc                                                       | Read when                                                               |
| --------------------------------------------------------- | ----------------------------------------------------------------------- |
| [troubleshooting/auth.md](../troubleshooting/auth.md)     | Diagnosing session, token, or redirect issues in production or dev      |
| [troubleshooting/docker.md](../troubleshooting/docker.md) | Diagnosing Docker/Prisma client sync issues, port conflicts, hot reload |
