# Architecture — `corporate/properworks`

## Overview

`corporate/properworks` is a standalone, dependency-free Node.js 24 web capsule preserving a
multi-page pre-rendered **Astro v6.1.9** site enhanced with **Swup 4.8.3** client-side page
transitions, **GSAP 3.15.0** timelines, **Lenis 1.3.23** smooth scrolling, **Tempus** unified
RAF loop, and **React 19.2.5** interactive islands.

```mermaid
flowchart LR
  Browser["Browser Client (Swup + GSAP + Lenis + React Islands)"] --> Server["server.js / src/server-app.mjs (Node 24 :4174)"]
  Server --> Pages["8 Static HTML Routes (/ .. /vehicle-amenities/)"]
  Server --> Assets["_astro/ + fonts/ + videos/ (Range 206) + favicon.svg"]
  Server --> GetApi["GET /api/{weather,events,car-of-the-month}/ -> api/*"]
  Server --> PostApi["POST /api/{membership-signup-form,space-rental-form}/"]
```

## Routes & Interactive Islands

| Route | HTML File | Hydrated Islands / Dynamic Panels |
| --- | --- | --- |
| `/` | `index.html` | `WeatherDisplay` (`GET /api/weather/`), background video blur/play |
| `/dashboard/` | `dashboard/index.html` | `WeatherDisplay`, `Marquee`, `event-cotm` panel (`GET /api/events/` → fallback `GET /api/car-of-the-month/`) |
| `/about/` | `about/index.html` | Scroll-triggered GSAP content blocks |
| `/membership/` | `membership/index.html` | `BenefitsTable` (SSR props), `Form` (`POST /api/membership-signup-form/`) |
| `/rent-the-space/` | `rent-the-space/index.html` | `Form` with `react-date-picker` (`POST /api/space-rental-form/`) |
| `/social-amenities/` | `social-amenities/index.html` | Scroll-triggered GSAP blocks |
| `/upcoming-events/` | `upcoming-events/index.html` | `EventsList` (`GET /api/events/`) |
| `/vehicle-amenities/` | `vehicle-amenities/index.html` | Scroll-triggered GSAP blocks |

## Deterministic Build & Packaging

- `scripts/install.mjs` verifies Node.js 24, dependency-free `package.json`, and integrity of all required runtime files.
- `scripts/build.mjs` copies runtime assets deterministically into `dist/` and writes `dist/build-manifest.json` with byte sizes and SHA-256 digests.
- `scripts/deploy-dry-run.mjs` checks `dist/` completeness, digest integrity, and the pinned `Dockerfile` without performing any external write.
