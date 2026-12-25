# Properworks (`corporate/properworks`)

Standalone SAFRS project capsule for the **Properworks Autodetailing Kediri** corporate web experience.

## Architecture (Source-First v2)

Built with **Astro 5**, **TypeScript**, **Tailwind CSS v4**, **React 19** interactive islands, **Swup 4**, **GSAP 3**, **Lenis 1.3**, and **Biome**:

- **Canonical Indonesian routes:** `/`, `/dashboard/`, `/tentang/`, `/layanan/`, `/standar-proses/`, `/paket/`, `/reservasi/`, `/edukasi/`
- **Legacy `301` redirects:** `/about/` → `/tentang/`, `/vehicle-amenities/` → `/layanan/`, `/social-amenities/` → `/standar-proses/`, `/membership/` → `/paket/`, `/rent-the-space/` → `/reservasi/`, `/upcoming-events/` → `/edukasi/`
- **SEO & Truthfulness:** Automated `/sitemap.xml`, `/robots.txt`, JSON-LD `AutoRepair` schema, and SPDS v2.5 truthfulness (no fabricated address, phone, prices, or unverified star ratings)
- **Media:** 50 unique studio images (`public/images/`), `Neue Plak` webfonts (`public/fonts/`), and Real-ESRGAN Full HD `1920x1080` background video (`public/videos/background-video.mp4`)

## Quick Start

Requirements: **Node.js 24.x** + **pnpm** (capsule-local lockfile `pnpm-lock.yaml`, zero monorepo coupling).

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

Open `http://127.0.0.1:4174/` in a browser (override with `HOST` and `PORT` environment variables).

## Documentation

- [AGENTS.md](AGENTS.md) — Capsule agent router and operating boundaries
- [docs/architecture.md](docs/architecture.md) — Source-first Astro 5 routes, React islands, smooth-scroll engine, server, and build pipeline
- [docs/data.md](docs/data.md) — Static JSON fixtures, form schemas, rate limiting, and PII boundaries
- [docs/testing.md](docs/testing.md) — Verification matrix and standalone extraction checks
- [SECURITY.md](SECURITY.md) — Security posture and prohibited actions
