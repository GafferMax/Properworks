# Properworks — Capsule Agent Router

## Operator

- Address the human owner as **Gaffer** (or **Doc**); chat in Bahasa Indonesia mixed with English (~70:30).
- Inside the Sentra monorepo, the root `AGENTS.md` also applies and wins on conflict.

Read `.agents/HANDOFF.md` first, then `.agents/CONTEXT.md`.

This file is the machine README for the `corporate/properworks` capsule. Humans start at
[README.md](README.md). It is sufficient after this directory is extracted into its own
repository. When nested in a governed repository, enclosing contribution controls still apply,
but no lifecycle command or standalone proof depends on them.

## Always

- Stay inside this capsule directory unless Gaffer explicitly expands scope.
- Treat this capsule as a fully standalone project that may be copied into its own repository.
- Preserve the 1:1 baseline template visual composition (8 HTML routes, `_astro/` bundles,
  `logo.BK1cuTto.css` tokens, `fonts/`, `videos/`, and `api/` fixtures) until Gaffer explicitly
  initiates the customization/rebrand phase.
- Use the capsule-owned Node.js 24 scripts and server (`server.js` + `src/server-app.mjs`).
  This dependency-free baseline intentionally has no npm dependencies, lockfile, Turbo, or Biome config.
- State CURRENT vs TARGET clearly. Do not claim a live production URL or external backend that is not verified.

## Ask First

- Shared-package, lockfile, CI, or root-rule edits (`R2`).
- Replacing the preserved static Astro/React build with a new framework source rewrite.
- Adding npm dependencies or joining a workspace.
- Production deploys, DNS changes, or connecting live third-party form/CRM/analytics endpoints (`R3`).

## Never

- Import or reference monorepo root `packages/`, `tools/`, `scripts/`, or another capsule.
- Commit secrets, `.env` files, real customer PII, or credentials into the capsule.
- Redesign colors, typography, layout, or section order before Gaffer approves moving past the 1:1 baseline.
- Weaken tests or an enclosing repository's contribution gates.

## Owned scope

- Project: Properworks corporate web capsule (currently 1:1 preserved template baseline).
- Human owner: **Gaffer** (dr. Ferdi Iskandar). Default risk: **R1**.
- Capsule path: `projects/corporate/properworks/**`.
- Consumed from monorepo root: none.
- Durable local decisions: `.agents/DECISIONS.md`.

## Exact commands

Run from this capsule root (`projects/corporate/properworks`):

```bash
node scripts/install.mjs
node --test tests/capsule-paths.test.mjs tests/server-routes.test.mjs tests/standalone-contract.test.mjs
node scripts/build.mjs
node scripts/deploy-dry-run.mjs
node server.js
```

CURRENT: Node.js 24, dependency-free capsule server on `http://127.0.0.1:4174` serving the 8
pre-rendered Astro/React/Swup/GSAP/Lenis routes, 3 `GET /api/*` JSON fixtures, and 2 local
validated `POST /api/*` form endpoints. `lint` and `typecheck` are explicitly not applicable in
`project.contract.json`; `install`, `test`, `build`, `run`, and `deployDryRun` are executable
capsule-owned commands.

## Read by task

| Task | Read |
| --- | --- |
| Any change | [README.md](README.md), `.agents/HANDOFF.md`, `.agents/CONTEXT.md` |
| Architecture & routes | [docs/architecture.md](docs/architecture.md) |
| Data & API fixtures | [docs/data.md](docs/data.md) |
| Testing & verification | [docs/testing.md](docs/testing.md) |
| Security posture | [SECURITY.md](SECURITY.md) |

## Risk

Default **R1** inside this capsule. Escalate: dependencies, lockfile, CI, or enclosing governance
edits → **R2**. Hosted production, DNS, live credentials, or real user data → **R3** (prior
explicit Gaffer authorization required).
