---
name: write-spec
description: Use when a finplan feature has an approved design doc and needs a formal spec before it can be planned. Invoke with `/write-spec <feature-name>`.
---

# Write Spec (fin_plan)

Produces a formal feature spec from an approved requirement design, with built-in UX and security review passes.

**Announce:** "Writing spec for `<feature-name>`. I'll fill any gaps, then run UX and security reviews before presenting it."

## Step 1: Load Context

Read in parallel:

- `docs/4. planning/<feature-name>/<feature-name>-design.md` — primary input (design doc from `/write-design`)
- `docs/2. design/_design-readme.md` — consult this first to identify which design doc covers your specific need (tokens, components, patterns, anchors, or definitions)
- `template.md` (in this skill's directory) — the spec template to fill
- `examples/sample.md` (in this skill's directory) — a fully-populated example showing the expected format and level of detail

## Step 2: Clarifying Questions

Before writing anything, identify gaps in the design that would affect the spec's accuracy.

**Settle before asking (PROC-014).** For each open question, first look for the answer in the sources in PROC-014's order that exist at this stage: rules, `docs/2. design/design-anchors.md`, the design docs, the approved design doc, and existing features and code. A question the sources settle is not asked; it becomes a **stated assumption** with its source. Ask only what is left **and** matters: two readings of what is wanted that lead to different outcomes, scope the sources do not cover, or anything on PROC-014's stop list. Ask those in batches of up to 5, in a table with the questions numbered, options lettered and a recommendation, one decision per question. The stated assumptions are shown in one list at this stage's approval gate, where the user can overturn any of them.

Ask when:

- A user story is unclear or could be interpreted multiple ways
- An acceptance criterion can't be written with confidence
- A schema field, API shape, or component is ambiguous
- A business rule is unspecified (e.g. what happens in edge case X?)

Do not ask about things Claude can determine independently from the design or existing codebase.

## Step 3: Write the Spec

Create the directory and spec file:

- **Path:** `docs/4. planning/<feature-name>/<feature-name>-spec.md`

Use the `template.md` loaded in Step 1. Fill every section — do not skip or rename sections.
Set `design_doc` to `docs/4. planning/<feature-name>/<feature-name>-design.md`.

Write the Implementation section at interface level — entities and relationships, operations and auth rules, UI units and responsibilities. Do NOT include Prisma syntax, HTTP routes, or component file paths; `/write-plan` produces those.

## Step 4: UX Review Pass

Review the spec against fin_plan's UX standards. Surface your reasoning as you go. Ask the user **only** when there is a genuine choice between two valid approaches that no source settles; collect such questions and ask them together, up to 5, in the table form above.

Check:

- **Waterfall model consistency** — does the feature respect the income → committed → discretionary → surplus flow?
- **Household multi-member support** — does the spec account for multiple members where relevant?
- **Pattern consistency** — does it follow conventions established in existing specs under `docs/4. planning/`?
- **Design system alignment** — are the right components, tokens, and motion patterns referenced?
- **State coverage** — loading, empty, error, and success states described?
- **Edge cases** — zero data, limits, conflicts between members?

Update the spec with any improvements from this pass.

## Step 5: Security Review Pass

Review the spec for security concerns relevant to fin_plan's stack (Fastify REST routes + Prisma + JWT access tokens with httpOnly refresh cookies + CSRF + shared Zod schemas). Surface your reasoning. Ask the user **only** when there is a genuine choice that no source settles, batched as above.

Check:

- **Authentication** — are all new routes JWT-protected? Any that intentionally aren't?
- **Authorisation** — can users only access their own household's data? Member roles respected?
- **Input validation** — will all inputs be validated via Zod schemas in `packages/shared`?
- **Data exposure** — does the API response shape avoid leaking sensitive fields?
- **Rate limiting** — does the feature need specific rate limit rules?
- **CSRF** — any state-mutating actions exposed to the browser that need CSRF consideration?
- **Audit / PII** — does anything get logged that shouldn't (tokens, personal data)?
- **Multi-tenancy** — any risk of cross-household data leakage?

Update the spec with any security notes or constraints surfaced.

## Step 6: Present and Approve

Present the final spec to the user. Point out key decisions made in the UX and security passes, and list the stated assumptions with their sources. Ask for approval.

If the user requests changes, make them and re-present.

## Step 7: Hand Off to Implementation Plan

Once approved, confirm the file is saved at `docs/4. planning/<feature-name>/<feature-name>-spec.md`.

Tell the user:

> "Spec approved and saved to `docs/4. planning/<feature-name>/<feature-name>-spec.md`.
>
> When you're ready to write the implementation plan, start a new chat and run:
> `/write-plan <feature-name>`"
