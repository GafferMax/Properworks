# Testing & Verification — `corporate/properworks`

## Capsule-Local Verification

Run from `projects/corporate/properworks`:

```bash
node scripts/install.mjs
node scripts/pnpm.mjs run typecheck
node scripts/pnpm.mjs run lint
node scripts/build.mjs
node scripts/pnpm.mjs run test
node scripts/deploy-dry-run.mjs
```

### Suites (`87` tests via `node --test --test-concurrency=1`)
1. `tests/capsule-paths.test.mjs` — Verifies SAFRS governance files, Astro source tree, standalone toolchain (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `astro.config.mjs`, `tsconfig.json`, `biome.jsonc`), legacy root `_astro/` purge, and 50/50 unique image mapping in `src/content/properworks.ts`.
2. `tests/server-routes.test.mjs` — Boots `src/server-app.mjs` on an ephemeral port and verifies all 8 canonical Indonesian routes, all 6 `301` legacy redirects, `/sitemap.xml` & `/robots.txt`, SPDS truthfulness on `/dashboard/` (no unverified 5-star icons), HTTP `206` MP4 Range streaming, all 3 `GET /api/*` JSON fixtures, both `POST /api/*` endpoints (validation, honeypot, bounded `429` rate limiter), path-traversal protection, and Vercel serverless handlers (`api/*.js`).
3. `tests/standalone-contract.test.mjs` — Validates `project.contract.json` (including real `lint` & `typecheck` commands), pinned `Dockerfile`, deterministic `dist/` build output, built-server HTTP smoke, and tamper rejection in `scripts/deploy-dry-run.mjs`.

## Standalone Isolated Extraction Proof

Copy `projects/corporate/properworks` (excluding `node_modules/`, `dist/`, `.astro/`) to an isolated temp directory outside the monorepo and execute all 6 commands above (`install` → `typecheck` → `lint` → `build` → `test` → `deploy-dry-run`) to prove zero coupling to the enclosing repository.
