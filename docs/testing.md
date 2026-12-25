# Testing & Verification — `corporate/properworks`

## Capsule-Local Verification

Run from `projects/corporate/properworks`:

```bash
node scripts/install.mjs
node --test tests/capsule-paths.test.mjs tests/server-routes.test.mjs tests/standalone-contract.test.mjs
node scripts/build.mjs
node scripts/deploy-dry-run.mjs
```

### Suites
1. `tests/capsule-paths.test.mjs` — Ensures all required SAFRS files, 8 HTML routes, fonts, video, CSS, JS, and API fixtures exist.
2. `tests/server-routes.test.mjs` — Starts the request handler on an ephemeral port and verifies all 8 HTML routes, `?dpl=` static asset serving, HTTP `206` MP4 Range streaming, all 3 `GET /api/*` JSON endpoints, both `POST /api/*` form endpoints (valid submission, missing fields, honeypot), and path-traversal protection.
3. `tests/standalone-contract.test.mjs` — Validates `project.contract.json`, `package.json`, pinned `Dockerfile`, deterministic `dist/` build output, built-server HTTP smoke, and tamper rejection in `scripts/deploy-dry-run.mjs`.

## Monorepo Extraction Proof (Optional Control Plane)

When nested in the Sentra monorepo, run from the monorepo root:

```bash
pnpm project:status corporate/properworks
pnpm project:verify corporate/properworks
pnpm governance
```
