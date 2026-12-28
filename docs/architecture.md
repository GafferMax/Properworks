# Architecture — `corporate/properworks`

## Overview

`corporate/properworks` is a standalone SAFRS web and operations capsule authored source-first with **Astro 5**, **TypeScript**, **Tailwind CSS v4** (`@tailwindcss/vite`), **React 19** interactive islands, **Swup 4**, **GSAP 3**, **Lenis 1.3**, **Three.js r188**, and **Biome**, served via a zero-dependency Node.js 24 HTTP + SQLite runtime (`server.js`, `src/server-app.mjs`, `src/os/*.mjs`) plus Vercel Serverless Function handlers (`api/*.js`) for static/stateless public deployments.

```mermaid
flowchart LR
  Source["src/ (Astro 5 + TS + Tailwind v4 + React 19 + Node 24 OS)"] --> Build["node scripts/build.mjs -> dist/ (130 deterministic files)"]
  Build --> Server["server.js / src/server-app.mjs (Node 24 :4174)"]
  Server --> Public["8 Public Indonesian Routes + 7 Legacy 301 Redirects + sitemap/robots"]
  Server --> Internal["Protected Internal Route (/dashboard/overview/)"]
  Server --> Assets["_astro/ + images/ (50 unique) + fonts/ + videos/ (Range 206)"]
  Server --> PublicApi["GET /api/{weather,events,car-of-the-month}/ + POST booking/consultation"]
  Server --> OsApi["Authenticated /api/os/* -> src/os/*.mjs + SQLite (v1-v7)"]
```

## Routes, Redirects & Surfaces

| Route | Legacy `301` Alias | Source Page | Purpose & Interactive Surface |
| --- | --- | --- | --- |
| `/` | — | `src/pages/index.astro` | `KineticHero` (fluid 4-headline slide), `WeatherDisplay`, background video |
| `/dashboard/` | — | `src/pages/dashboard/index.astro` | Public dark-luxury bento hub (`DashboardHero` + Three.js clearcoat canvas, `DashboardSpotlight`, `DashboardReservation`, `DashboardServiceTile`, `DashboardStudioInfo` with `TacticalKediriMap`) |
| `/tentang/` | `/about/` | `src/pages/tentang/index.astro` | `InnerPageShell` + scroll-revealed studio story blocks |
| `/layanan/` | `/vehicle-amenities/` | `src/pages/layanan/index.astro` | 4 core detailing services aligned with verified Wash/Coating/PPF workflows |
| `/standar-proses/` | `/social-amenities/` | `src/pages/standar-proses/index.astro` | Verified multi-step workshop workflow stages |
| `/paket/` | `/membership/` | `src/pages/paket/index.astro` | `BenefitsTable` + `ConsultationForm` (`POST /api/membership-signup-form/`) |
| `/reservasi/` | `/rent-the-space/` | `src/pages/reservasi/index.astro` | `BookingForm` (`POST /api/space-rental-form/`, persists `pending` request to SQLite when OS runtime is active) |
| `/edukasi/` | `/upcoming-events/` | `src/pages/edukasi/index.astro` | `EventsList` (`GET /api/events/`) |
| `/dashboard/overview/` | `/os/` | `src/pages/dashboard/overview.astro` | `noindex, nofollow` full-viewport operational Dashboard (`Overview.tsx`), the only staff screen: login, Ringkasan KPIs/revenue charts, Booking & Kalender, Work Order, Pelanggan & Mobil with follow-up, Invoice & Bayar, AI Agent, Knowledge & SOP, Pengaturan (prices, staff accounts, backup, activity log) and own password |
| `/sitemap.xml` | — | `src/pages/sitemap.xml.ts` | XML sitemap for the 8 public canonical routes |

## Properworks OS Backend (`src/os/`)

All backend capabilities run purely on Node.js 24 built-in modules (`node:sqlite`, `node:crypto`, `node:fs`, `node:http`, native `fetch`) with zero extra npm dependencies:

- `schema.mjs` & `db.mjs` — SQLite WAL migrations `v1`–`v7`, isolated DB resolution (`PW_DB_PATH` / `PW_DATA_DIR`, never writing inside `dist/`), and synthetic demo seeding (blocked in `NODE_ENV=production` without explicit `PW_DEMO_PASSWORD` or `PW_SKIP_SEED=1`).
- `auth.mjs`, `rbac.mjs`, `audit.mjs`, `errors.mjs`, `time.mjs` — `scrypt` password hashing, `HttpOnly` cookie sessions, CSRF header validation, 3-role RBAC (`owner`, `staff`, `technician`), WIB (`Asia/Jakarta`) date utilities, and audit logging.
- `bookings.mjs`, `customers.mjs`, `operations-profile.mjs` — Public & walk-in booking queue (`pending` → manual staff confirmation), customer/vehicle CRM, referral channels, manual pickup/delivery notes (redacted from technician), and SPDS v2.5 operational workflow/G2 readiness registry.
- `work-orders.mjs`, `invoices.mjs`, `pdf.mjs` — Atomic idempotent check-in to single Work Order with workflow-seeded QC checklists, job approval, handover, Draft/Final immutable sequential invoices, native `%PDF-1.4` binary generator, accessible Print HTML view, and full/partial manual payment ledger with auditable voiding.
- `followups.mjs` — Follow-up list of promo-consented customers without a recent contact or an upcoming booking, plus the contact log behind it.
- `service-record.mjs` — Printable service record for a job that is ready for pickup or handed over, with PIC-verified aftercare text and without customer phone, QC notes or arrival condition.
- `services.mjs`, `create-owner.mjs` — Owner-only service prices, durations and active state, and the server command that creates the first owner on an empty database or, with `--reset`, sets a new password for an active owner.
- `dashboard.mjs`, `knowledge.mjs` — Deterministic operational summary (`U10`) with technician financial/PII redaction and versioned PIC-managed Knowledge Base CRUD (`knowledge_articles`).
- `agent.mjs`, `agent-guard.mjs`, `agent-tools.mjs`, `agent-provider.mjs` — Read-only Internal AI Agent (`D32`, `U14a`–`U14c`) with 6 allowlisted RBAC tools, draft-only booking/WhatsApp handoffs, `promo_opt_out` exclusion, `CLIENT_DATA_GAPS` honest refusal, prompt-injection defense, outbound PII redaction, token budget cap, and deterministic `fallback_manual` mode.
- `backup.mjs` & `router.mjs` — Hot SQLite backup/verification/restore (`v1`–`v7` backward compatible) and `/api/os/*` HTTP router.

## Client Motion, WebGL & Typography

- **Motion & Scroll (`src/scripts/`):** `motion-prefs.ts`, `scroll-engine.ts` (Single Active Lenis Arbiter), `reveals.ts` (`IntersectionObserver` pure-transform GSAP), `dashboard/*` choreography, `webgl/*` (native Three.js r188 sculpted automotive clearcoat canvas), and `main.ts` (Swup 4 router).
- **Typography (`src/styles/`):** Native browser/OS root `rem` (zero `62.5%` or `px` root overrides), `<meta name="text-scale" content="scale">` across all layouts and invoice print HTML, fluid `clamp(rem + vw)` headings (ratio `<= 2.5x`), `>= 0.75rem` (`12px`) minimum legible size, unitless `line-height`, `font-display: swap`, `font-size-adjust: from-font`, and `em` responsive breakpoints.

## Deterministic Build & Packaging

- `scripts/install.mjs` verifies Node.js 24, runs `pnpm install --frozen-lockfile`, and validates required source files.
- `scripts/build.mjs` runs `astro build` into `dist/`, stages `server.js`, `src/server-app.mjs`, `src/os/*.mjs`, `api/*` JSON fixtures, and `dist/package.json`, then writes `dist/build-manifest.json` with byte sizes and SHA-256 digests (`130` deterministic files).
- `scripts/deploy-dry-run.mjs` validates `dist/` completeness, digest integrity, and the pinned `Dockerfile` without performing any external write.
