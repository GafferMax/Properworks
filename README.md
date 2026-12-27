# Properworks (`corporate/properworks`)

Standalone SAFRS project capsule for **Properworks Autodetailing Kediri** — combining the dark-luxury public corporate web experience with the lean **Properworks OS** internal operations suite (Phases 1–4, Migration `v1`–`v5`).

## Architecture (Source-First v2.5)

Built with **Astro 5**, **TypeScript**, **Tailwind CSS v4**, **React 19** islands, **Swup 4**, **GSAP 3**, **Lenis 1.3**, **Three.js r188**, **Biome**, and a zero-dependency **Node.js 24 + built-in SQLite (`node:sqlite`)** backend:

- **Public Indonesian routes (8):** `/`, `/dashboard/`, `/tentang/`, `/layanan/`, `/standar-proses/`, `/paket/`, `/reservasi/`, `/edukasi/`
- **Internal operational routes (2, `noindex, nofollow`):** `/dashboard/overview/` (full-viewport Overview Dashboard) and `/os/` (Staff OS workspace)
- **Legacy `301` redirects (6):** `/about/` → `/tentang/`, `/vehicle-amenities/` → `/layanan/`, `/social-amenities/` → `/standar-proses/`, `/membership/` → `/paket/`, `/rent-the-space/` → `/reservasi/`, `/upcoming-events/` → `/edukasi/`
- **Properworks OS MVP (`U01`–`U14c`):** Staff auth & RBAC (`owner`, `staff`, `technician`), public/walk-in bookings & manual calendar, CRM & vehicles, Work Orders with QC checklists & handover, immutable numbered Draft/Final Invoices + binary `%PDF-1.4` & Print HTML, manual full/partial payments, PIC-managed Knowledge Base, and read-only Internal AI Agent (`D32`) with draft-only handoffs and `fallback_manual` mode.
- **Typography & Accessibility:** Modern Web Guidance compliant across all routes and print views (`<meta name="text-scale" content="scale">`, native `rem` + `clamp(rem + vw)` fluid scale, `>= 0.75rem` floor, unitless `line-height`, `font-display: swap`).
- **SEO, Truthfulness & Media:** Automated `/sitemap.xml`, `/robots.txt`, JSON-LD `AutoRepair` schema, SPDS v2.5 zero-fabrication truthfulness, 50 unique studio images (`public/images/`), `Neue Plak` / `Inter` / `Geist` webfonts, and Full HD background video (`public/videos/background-video.mp4`).

## Repository Layout

```text
projects/corporate/properworks/
├── api/             # Static GET JSON fixtures & Vercel serverless POST handlers
├── docs/            # Engineering docs (architecture, data, testing) & internal SPDS v2.5 specs
├── public/          # 50 unique studio images, fonts, video, favicon, robots.txt
├── scripts/         # Capsule-owned lifecycle scripts (install, pnpm, build, deploy-dry-run)
├── src/
│   ├── assets/      # Dashboard Inter & Geist webfonts
│   ├── components/  # Public Astro/React islands, Staff OS (/os/), and Overview Dashboard UI
│   ├── content/     # Single-source-of-truth public copy & media registry (properworks.ts)
│   ├── layouts/     # BaseLayout.astro (public) and OsLayout.astro (staff)
│   ├── os/          # Zero-dependency Node 24 + SQLite Properworks OS backend (v1–v5)
│   ├── pages/       # 10 Astro pages + sitemap.xml.ts
│   ├── scripts/     # Swup, Lenis, GSAP motion, and Three.js automotive clearcoat canvas
│   ├── styles/      # Native rem CSS architecture (tokens, global, dashboard, scroll, overview)
│   └── server-app.mjs
├── tests/           # 8 automated test suites (155 tests)
├── Dockerfile       # Pinned Node 24 Alpine non-root runtime image
├── project.contract.json
└── server.js        # Standalone Node 24 HTTP server entrypoint
```

## Quick Start

Requirements: **Node.js 24.x** + **pnpm** (`pnpm-lock.yaml` owned locally, zero monorepo coupling).

Run from `projects/corporate/properworks`:

```bash
node scripts/install.mjs
node scripts/pnpm.mjs run typecheck
node scripts/pnpm.mjs run lint
node scripts/build.mjs
node scripts/pnpm.mjs run test
node scripts/deploy-dry-run.mjs
node server.js
```

Open `http://127.0.0.1:4174/` for the public site, `http://127.0.0.1:4174/dashboard/overview/` for the operational dashboard, or `http://127.0.0.1:4174/os/` for Staff OS (override with `HOST`, `PORT`, and `PW_DB_PATH`).

## Documentation

- [AGENTS.md](AGENTS.md) — Capsule agent router and operating boundaries
- [docs/architecture.md](docs/architecture.md) — Public Astro 5 routes, Properworks OS architecture, motion/WebGL, and build pipeline
- [docs/data.md](docs/data.md) — Public JSON fixtures, SQLite `v1`–`v5` schema, backup/restore, and PII boundaries
- [docs/testing.md](docs/testing.md) — Test matrix (155 tests across 8 suites) and standalone extraction proof
- [SECURITY.md](SECURITY.md) — Auth/RBAC, AI guardrails, HTTP headers, container hardening, and secret hygiene
