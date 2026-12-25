# Properworks (`corporate/properworks`)

Standalone SAFRS project capsule for the Properworks corporate web experience.

## Current Baseline (1:1 Template Phase)

This capsule preserves the captured **363 Car & Social Club** multi-page Astro/React/Swup/GSAP/Lenis
template 1:1 (all 8 routes, `_astro/` modules, CSS tokens, fonts, video, and API JSON fixtures) as
the verified baseline before iterative customization and rebranding.

## Quick Start

Requirements: **Node.js 24.x** (zero external npm dependencies).

Run from `projects/corporate/properworks`:

```bash
node scripts/install.mjs
node --test tests/capsule-paths.test.mjs tests/server-routes.test.mjs tests/standalone-contract.test.mjs
node scripts/build.mjs
node scripts/deploy-dry-run.mjs
node server.js
```

Open `http://127.0.0.1:4174/` in a browser (override with `HOST` and `PORT` environment variables).

## Documentation

- [AGENTS.md](AGENTS.md) — Capsule agent router and operating boundaries
- [docs/architecture.md](docs/architecture.md) — Routes, client islands, server, and build pipeline
- [docs/data.md](docs/data.md) — Static JSON fixtures, form schemas, and PII boundaries
- [docs/testing.md](docs/testing.md) — Verification matrix and standalone extraction checks
- [SECURITY.md](SECURITY.md) — Security posture and prohibited actions
