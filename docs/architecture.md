# Architecture — `corporate/properworks`

## Overview

`corporate/properworks` is a standalone SAFRS web capsule authored source-first with **Astro 5**, **TypeScript**, **Tailwind CSS v4** (`@tailwindcss/vite`), **React 19** interactive islands, **Swup 4**, **GSAP 3**, **Lenis 1.3**, and **Biome**, served via a dependency-free Node.js 24 HTTP server (`server.js` + `src/server-app.mjs`) and Vercel Serverless Function handlers (`api/*.js`).

```mermaid
flowchart LR
  Source["src/ (Astro 5 + TS + Tailwind v4 + React 19)"] --> Build["node scripts/build.mjs -> dist/ (98 deterministic files)"]
  Build --> Server["server.js / src/server-app.mjs (Node 24 :4174) or Vercel CDN"]
  Server --> Pages["8 Indonesian Routes + 6 Legacy 301 Redirects + sitemap.xml + robots.txt"]
  Server --> Assets["_astro/ + images/ (50 unique) + fonts/ + videos/ (Range 206)"]
  Server --> GetApi["GET /api/{weather,events,car-of-the-month}/ -> api/*"]
  Server --> PostApi["POST /api/{membership-signup-form,space-rental-form}/ (validated + 429 rate-limited)"]
```

## Canonical Routes, Legacy Redirects & Islands

| Canonical Route | Legacy `301` Alias | Source Page | Interactive Islands / Behavior |
| --- | --- | --- | --- |
| `/` | — | `src/pages/index.astro` | `KineticHero` (CSS 4-headline vertical slide), `WeatherDisplay` (`GET /api/weather/`), live background video |
| `/dashboard/` | — | `src/pages/dashboard/index.astro` | Bento Row 1 (`01`–`06`) + Row 2 (`07`–`10` with `TacticalKediriMap` & neutral `Ulasan Asli Google Maps` badge), `WeatherDisplay`, `DashboardRow2`, dynamic `event-cotm` highlight |
| `/tentang/` | `/about/` | `src/pages/tentang/index.astro` | `InnerPageShell` (instant LCP hero) + scroll-revealed GSAP editorial blocks |
| `/layanan/` | `/vehicle-amenities/` | `src/pages/layanan/index.astro` | 4 core detailing services + scroll-revealed cards |
| `/standar-proses/` | `/social-amenities/` | `src/pages/standar-proses/index.astro` | 4-stage inspection-to-aftercare process blocks |
| `/paket/` | `/membership/` | `src/pages/paket/index.astro` | `BenefitsTable` (React tab comparison), `ConsultationForm` (`#membership-form`, `POST /api/membership-signup-form/`) |
| `/reservasi/` | `/rent-the-space/` | `src/pages/reservasi/index.astro` | `BookingForm` (`#space-rental-form`, `POST /api/space-rental-form/`) |
| `/edukasi/` | `/upcoming-events/` | `src/pages/edukasi/index.astro` | `EventsList` (`GET /api/events/` with loading/empty/error states) |
| `/sitemap.xml` | — | `src/pages/sitemap.xml.ts` | Generated XML sitemap for all 8 canonical routes |

## Client Motion & Scroll Architecture (`src/scripts/`)

- `src/scripts/motion-prefs.ts` — Centralized `prefers-reduced-motion` detection & listener.
- `src/scripts/scroll-engine.ts` — Single Active Lenis Arbiter (`scrollHeight > clientHeight + 1` guard), unified Swup anchor/top scrolling with `scroll-margin-top`, debounced `ResizeObserver`, and clean `window.dispatchEvent(new CustomEvent("lenis:refresh"))` integration.
- `src/scripts/reveals.ts` — `IntersectionObserver`-driven pure-transform GSAP reveals (zero rAF `getBoundingClientRect` polling; top hero frames excluded for instant LCP).
- `src/scripts/motion/motion-tokens.ts` — Shared physical motion durations & easing curves.
- `src/scripts/dashboard/{dashboard-motion,dashboard-interactions,dashboard-transitions}.ts` — Staggered panel entry, pointer-reactive photographic hover, yellow CTA light sweep, and Swup 4 transition choreography.
- `src/scripts/webgl/{capabilities,automotive-geometry,automotive-shader,service-states,renderer-controller,automotive-scene}.ts` — Dynamically imported native Three.js r188 sculpted automotive clearcoat hood scene (`1` draw call, `0` extra GPU textures, `AgXToneMapping`, analytical dark studio ceiling reflection GLSL shader, 4 interactive optical material simulations: high-CRI 50/50 swirl inspection, trickling wet rinse streams, 3-scale hydrophobic ceramic water pearls, and 8-mil optical PPF bevel edge; DPR cap `1.5` desktop / `1.25` mobile, visibility/viewport pause, context-loss handling, and full GPU disposal on navigation).
- `src/scripts/dashboard.ts` — Live highlight panel loader (`GET /api/events/` → fallback `GET /api/car-of-the-month/`) plus `mountPageEffects()` / `teardownPageEffects()` lifecycle orchestration with stale async mount cancellation.
- `src/scripts/main.ts` — Single Swup 4 router initialization (`SwupHeadPlugin`, `SwupBodyClassPlugin`, `SwupJsPlugin`) coordinating `ActionBar`, blurred background video transitions, and lifecycle teardown/mount.

## Deterministic Build & Packaging

- `scripts/install.mjs` verifies Node.js 24, runs `pnpm install --frozen-lockfile`, and validates required source files.
- `scripts/build.mjs` runs `astro build` into `dist/`, copies static API fixtures (`dist/api/`), and writes `dist/build-manifest.json` with byte sizes and SHA-256 digests (`98` deterministic files).
- `scripts/deploy-dry-run.mjs` checks `dist/` completeness, digest integrity, and the pinned `Dockerfile` without performing any external write.
