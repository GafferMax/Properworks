# HANDOFF

## Current State

- `projects/corporate/properworks` has been modernized on branch `feat/properworks-modernize-v2` into a clean, source-first standalone SAFRS capsule (`corporate/properworks`, risk `R1`) powered by **Astro 5 + TypeScript + Tailwind CSS v4 + React 19 + Swup 4 + GSAP 3 + Lenis 1.3 + Biome 1.9.4**.
- **Single Source of Truth & Media Hygiene:**
  - Typed content & media registry at `src/content/properworks.ts` preserving all **50/50 unique studio visuals** (`public/images/`, 0 duplicates, 0 orphaned files, responsive `srcset` + `sizes`) + Real-ESRGAN Full HD `1920x1080` studio loop (`public/videos/background-video.mp4`) + `Neue Plak` webfonts (`public/fonts/`).
  - Purged 141 orphaned legacy 363sudbury `_astro/*.webp` files, `_ext/`, captured HTML directories, and 1 unused image (**-15.1 MB+**, `dist/` shrank from `252` files to `97` deterministic files).
- **Semantic Indonesian Routes, SEO & Truthfulness:**
  - Canonical routes: `/`, `/dashboard/`, `/tentang/`, `/layanan/`, `/standar-proses/`, `/paket/`, `/reservasi/`, `/edukasi/` with `301` redirects from legacy slugs (`/about/`, `/vehicle-amenities/`, `/social-amenities/`, `/membership/`, `/rent-the-space/`, `/upcoming-events/`) configured in both `src/server-app.mjs` and `vercel.json`.
  - Added `/sitemap.xml` (`src/pages/sitemap.xml.ts`), `/robots.txt`, per-page OG/Twitter metadata, single `<h1>` per route, skip-to-content link targeting focusable `#swup` (`tabindex="-1"`), `<nav aria-label="Navigasi utama">`, and `AutoRepair` JSON-LD in `BaseLayout.astro`.
  - SPDS v2.5 truthfulness enforced: Card `09 Review Google` displays neutral `Ulasan Asli Google Maps` badge (zero unverified 5-star ratings), consistent `~4 tahun` / `sekitar 4 tahun` phrasing, zero fabricated street address, WA number, prices, warranty years, or scratch-proof claims.
- **Interactive React 19 Islands & Typed Motion Engine:**
  - Islands: `WeatherDisplay.tsx`, `BenefitsTable.tsx` (complete WAI-ARIA `tablist`/`tabpanel` + arrow/Home/End keyboard nav), `ConsultationForm.tsx`, `BookingForm.tsx` (client + server Bahasa Indonesia validation, `aria-invalid`, `color-scheme: dark`, preserved `:focus-visible` outlines), `EventsList.tsx`.
  - Typed motion modules (`src/scripts/{main,scroll-engine,reveals,dashboard,motion-prefs}.ts`): Swup 4 `astro:after-swap` React root unmount + `bootstrapAstroIslands()` for seamless hydration from island-free routes, Single Active Lenis Arbiter with stopped rAF under `prefers-reduced-motion: reduce`, `IntersectionObserver` pure-transform reveals with GSAP timeline cleanup, instant-LCP top heroes (`InnerPageShell.astro`), and reduced-motion video pause.
- **Server & Container Hardening:**
  - `src/server-app.mjs`: exported frozen `SECURITY_HEADERS` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) reused by both Node routes and Vercel `api/{membership-signup-form,space-rental-form}.js` early `405` responses (with `Allow: POST` and `Cache-Control: no-store`), bounded LRU-evicting `429` POST rate limiter (proxy headers trusted only when `VERCEL=1` or `TRUST_PROXY=1`), 64 KB payload cap (`413`), 2,000-char field cap, safe streaming for `.mp4` / `>=1 MB` assets, and localized Bahasa Indonesia error messages.
  - `server.js`: graceful `SIGTERM`/`SIGINT` shutdown and HTTP timeouts.
  - `.dockerignore`: excludes `.git`, `.astro`, `node_modules`, `dist`, `docs`, `sources`, `tests`, `*.md`.
- **Browser QA Polish Applied:**
  - Instant LCP hero paint on inner pages (`opacity: 1` on frame 1).
  - Desktop `1280x800` Card `08 Lokasi Garage` tactical map callout repositioned (`translate(260,68)`) with `0` overlap against left copy (`max-w-[22ch]`) and top-right icon badge.
  - Mobile `390x844` Dashboard `.pw-dash-scroll` bottom padding increased (`calc(var(--action-buttons-height) + 3.4rem)`) giving Card `10 Alur Studio` (`04 Aftercare`) `33.75px` clean clearance above the fixed `Tutup` bar.

## Verification Evidence

- `node scripts/install.mjs`: PASS (Node 24.18.0, 28 source files, frozen lockfile).
- `node scripts/pnpm.mjs run typecheck` (`astro check`): PASS (`0` errors, `0` warnings, `0` hints across 32 files).
- `node scripts/pnpm.mjs run lint` (`biome check`): PASS (44 files, `0` errors).
- `node scripts/build.mjs`: PASS (`dist/`, `97` deterministic files built in ~1.7s).
- `node scripts/pnpm.mjs run test`: PASS (`88/88` tests passing, `0` fail — including security headers, `413`/`416`/`405`/`429` anti-spoofing, Indonesian error localization, 50/50 unique images, 0 orphaned images, and tamper-detection dry run).
- `node scripts/deploy-dry-run.mjs`: PASS (`97` verified artifact files, no external write).
- **Isolated Extraction Proof** (copied outside monorepo to temp directory without `node_modules`/`dist`/`.astro`): PASS across all 6 lifecycle commands (`install`, `typecheck`, `lint`, `build`, `test`, `deploy-dry-run`).
- **Desktop `1280x800` & Mobile `390x844` Browser QA + Swup Island Hydration E2E:** PASS (`0` console errors, `0` failed HTTP requests; verified direct `/about/` → `/tentang/`, Swup click flow `/tentang/` → `/dashboard/` → `/reservasi/` → `/paket/` → `/edukasi/` hydrating all 5 React islands, Card `08` zero overlap, Mobile Card `10` `33.75px` clearance, `0` horizontal overflow).
- **Independent Read-Only Re-Review:** **PASS (`9.10 / 10` Big-8 average, all 8 pillars `>= 9.0 / 10`, `0` Critical / `0` Major / `0` blocking Minor).**

## Remaining Notes / Next Action

- **Live Production v2 Published:** `https://properworks.vercel.app` (`dpl_GLCd3dWXvHBQUy6cBMaJ8xyjbLkj`, `READY`) synced from `https://github.com/GafferMax/Properworks` (`main` commit `f1486e5`, excluding internal `docs/spds/`, `sources/`, `dist/`, `.astro/`, `node_modules/`). Local branch `feat/properworks-modernize-v2` now also includes Step 4 minor A11y (`#swup tabindex="-1"`) and serverless early-`405` security header polish (not yet synced to public production; requires R3 approval to publish or can batch with G2 client data updates).
- Real workshop address, WhatsApp number, verified pricing/warranty terms remain pending G2 (`docs/spds/01-discovery/CLIENT_REQUIREMENTS_VALIDATION_v2.5.md`).
- Note for monorepo merge: root `main` in `e:\Devops\monorepo` is currently checked out in a separate active worktree (`E:/Devops/Monorepo.worktrees/sentrapedia-paket-3`); keep `feat/properworks-modernize-v2` isolated until that worktree resolves.
