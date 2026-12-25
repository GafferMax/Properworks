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
- Treat this capsule as a fully standalone project that may be copied into its own repository
  (owns its own `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `astro.config.mjs`,
  `tsconfig.json`, and `biome.jsonc`).
- Maintain the source-first **Astro 5 + TypeScript + Tailwind CSS v4 + React 19 + Swup 4 + GSAP 3 + Lenis 1.3** architecture under `src/`, keeping content centralized in `src/content/properworks.ts` (50/50 unique studio images under `public/images/`).
- Preserve SPDS v2.5 truthfulness: never fabricate street address, WhatsApp/phone number, pricing, warranty years, scratch-proof claims, or unverified star ratings before G2 sign-off.
- Preserve semantic Indonesian canonical routes (`/`, `/dashboard/`, `/tentang/`, `/layanan/`, `/standar-proses/`, `/paket/`, `/reservasi/`, `/edukasi/`) and `301` legacy slug redirects (`/about/`, `/vehicle-amenities/`, `/social-amenities/`, `/membership/`, `/rent-the-space/`, `/upcoming-events/`).
- State CURRENT vs TARGET clearly. Do not claim a live production URL or external backend that is not verified.

## Ask First

- Shared-package, lockfile, CI, or root-rule edits (`R2`).
- Adding new npm dependencies or joining an enclosing monorepo workspace.
- Production deploys, DNS changes, or connecting live third-party form/CRM/analytics endpoints (`R3`).

## Never

- Import or reference monorepo root `packages/`, `tools/`, `scripts/`, or another capsule.
- Commit secrets, `.env` files, real customer PII, or credentials into the capsule.
- Export internal `docs/spds/`, `sources/`, `dist/`, `.astro/`, or `node_modules/` to public repositories.
- Weaken tests, Biome lint rules, `astro check` type safety, or an enclosing repository's contribution gates.

## Owned scope

- Project: Properworks Autodetailing Kediri corporate web capsule (source-first v2 Astro 5 architecture).
- Human owner: **Gaffer** (dr. Ferdi Iskandar). Default risk: **R1**.
- Capsule path: `projects/corporate/properworks/**`.
- Consumed from monorepo root: none.
- Durable local decisions: `.agents/DECISIONS.md`.

## Exact commands

Run from this capsule root (`projects/corporate/properworks`):

```bash
node scripts/install.mjs
node scripts/pnpm.mjs run typecheck
node scripts/pnpm.mjs run lint
node scripts/build.mjs
node scripts/pnpm.mjs run test
node scripts/deploy-dry-run.mjs
node server.js
```

CURRENT: Node.js 24 + pnpm standalone Astro 5 capsule (`dist/` built from `src/` + `public/`) served locally on `http://127.0.0.1:4174` via `server.js` + `src/server-app.mjs` (8 Indonesian routes, 6 `301` legacy redirects, `sitemap.xml`, `robots.txt`, 3 `GET /api/*` JSON fixtures, 2 local validated & rate-limited `POST /api/*` endpoints). All 7 `project.contract.json` lifecycle commands (`install`, `lint`, `typecheck`, `test`, `build`, `run`, `deployDryRun`) are executable capsule-owned commands.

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
