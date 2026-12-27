# Capsule Source (`src/`)

Capsule-owned source tree for `corporate/properworks`:

- `assets/` — Self-hosted `Inter` and `Geist` webfonts for `/dashboard/overview/`.
- `components/` — Public Astro components (`dashboard/`, `ActionBar`, `InnerPageShell`, `KineticHero`, `TacticalKediriMap`), React interactive islands (`islands/`), Staff OS panels (`os/`), and Codex Overview Dashboard views (`overview/`).
- `content/properworks.ts` — Single source of truth for public Indonesian copy and 50 unique studio image mappings.
- `layouts/` — `BaseLayout.astro` (public Swup/video layout) and `OsLayout.astro` (isolated Staff OS layout).
- `os/` — Zero-dependency Node.js 24 + `node:sqlite` backend (`v1`–`v5`: auth, RBAC, bookings, CRM, Work Orders, immutable Invoices + PDF/Print, Payments, Knowledge Base, read-only AI Agent, backups, and `/api/os/*` router).
- `pages/` — 8 public Indonesian routes, 2 internal routes (`/dashboard/overview/`, `/os/`), and `sitemap.xml.ts`.
- `scripts/` — Client motion/scroll engine (Swup 4, Lenis 1.3, GSAP 3) and Three.js r188 automotive clearcoat canvas (`webgl/`).
- `styles/` — Native `rem` Modern Web Guidance stylesheets (`tokens.css`, `global.css`, `dashboard.css`, `scroll.css`, `overview.css`).
- `server-app.mjs` — Pure Node.js 24 HTTP server handler combining static public routes, `301` legacy redirects, Range `206` MP4 streaming, public form handlers, and `/api/os/*` routing.
