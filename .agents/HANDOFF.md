# HANDOFF

## Current State

- `projects/corporate/properworks` is active and verified as standalone SAFRS capsule `corporate/properworks` (risk `R1`, registered in `projects/corporate/AGENTS.md` and `projects/corporate/README.md`).
- Front-end rebrand to **Properworks Autodetailing Kediri** (Bahasa Indonesia, aligned with `docs/spds` v2.5) with **50/50 100% unique zero-redundancy studio visuals** across all 8 routes + `api/car-of-the-month`:
  - **12 real Properworks studio shoots** (29 responsive `.webp`/`.png` files) + **7 dark-luxury AI studio photos** (`pw-ai-*.webp` + tack-sharp SUV studio bay for `Alur Reservasi Tanpa Akun`) + **watermark-free angles extracted from the original Properworks studio video** (`pw-vid-*.webp`, AI-upscaled 4x via Real-ESRGAN `realesrgan-x4plus` on AMD Radeon RX 6750 XT) + **editorial macro/reframed studio perspectives** (`pw-mac-*.webp`, AI-upscaled on GPU) = **50 unique assets for 50 image slots (0 duplicates site-wide, 0 motion blur)** with unified dark-luxury studio color grading.
  - **AI-upscaled Full HD `1920x1080` widescreen Properworks background video** (`videos/background-video.mp4`, 14.17s, 24fps cinema, H.264 High, CRF 15, `10.66 Mbps`, `bt709`, muted, `+faststart`, 18.02 MB): pre-deblocked & debanded, upscaled 2x via **Real-ESRGAN Vulkan (`realesr-animevideov3`)** on AMD Radeon RX 6750 XT to `2160x1216`, then supersampled to `1920x1080` with anti-banding micro-grain.
- **Dashboard subtle signature differentiation (`dashboard/index.html`):** scoped `<style data-pw-dashboard="">` adding frosted glass hairline borders with `#eaff00` hover glow, monospace `01`–`06` technical index tags + live Kediri dot, 4-service pills (`Wash`, `Detailing`, `Coating`, `PPF`), top gradient scrim on `Sorotan Workshop`, inverted acid-lime primary CTA card on `Reservasi Jadwal` (`06`), plus a scrollable Row 2 (`07 Kota Kediri`, `08 Lokasi Garage` dark tactical map with mobile callout collision guard, `09 Review Google`, `10 Alur Studio`) matching the exact Row 1 bento glass-card language.
- **Home kinetic sliding hero (`index.html`):** 4 rotating headlines (`Presisi untuk Setiap Detail`, `Kilap Terukur, Proteksi Nyata`, `Standar Studio untuk Mobil Anda`, `Dirawat Teliti, Terjaga Lama`) with zero-gap 2026 kinetic vertical mask-slide + optical blur-to-sharp CSS animation and synchronized acid-lime progress bars.
- **Global top-left prototype badge:** persistent `PROTOTYPE | By Sentra Artificial Intelligence` badge placed in the top-left gutter outside `#swup` across all 8 HTML routes (verified 4px clearance above `PW` logo on `390x844` mobile and clean gutter fit on desktop).
- **Smooth scrolling refactor (`_astro/pw-scroll.css`, `_astro/text-shine.DS7ETHJz.js`, `_astro/layout...RsnrELP9.js`):** replaced 60–120Hz `getBoundingClientRect()` rAF polling with `IntersectionObserver`, unified Single Active Lenis Arbiter (`scrollHeight > clientHeight + 1` guard + `.pw-dash-scroll` `overflow-x: clip`), removed conflicting CSS `scroll-smooth` / `scroll-behavior: smooth`, routed Swup anchors through Lenis with `scroll-margin-top`, fixed `Ft()` Swup hook leak, switched `oi`/`yi`/`si` reveals to pure transforms, and added global `prefers-reduced-motion` support (while keeping `_astro/logo.BK1cuTto.css` untouched).
- **Vercel auto-publish & public preview live:**
  - Standalone repository: `https://github.com/GafferMax/Properworks` (`main` squashed to clean single commit `c147ff5`, author `GafferMäx`, `Co-Authored-By: Gravity`), excluding `dist/`, `sources/`, `_ext/`, and internal `docs/spds/`.
  - Vercel project `properworks` (`prj_p4GsHrZBwIGxRm2MoYmRYbMB2DoA`, team `Sentra Artificial Intelligence`) linked to `GafferMax/Properworks` (`main`), `ssoProtection` disabled (`enabled: false`) per Gaffer's approval for public client preview.
  - Latest production deployment `dpl_2cXv7VfBbcyS4S5fvHgGGmiUWZzE` = `READY` at `https://properworks.vercel.app` (verified public anonymous HTTP `200` on `/`, `/dashboard/`, and explicit `Content-Type: application/json; charset=utf-8` on `/api/weather/`, `/api/car-of-the-month/`, `/api/events/`).

## Verification Evidence

- `node scripts/install.mjs`: PASS (Node 24.18.0, 26 runtime files).
- `node --test tests/capsule-paths.test.mjs tests/server-routes.test.mjs tests/standalone-contract.test.mjs`: PASS (90/90, including Vercel Serverless Function wrapper tests and `_astro/pw-scroll.css` conflict-free smooth scroll assertions).
- `node scripts/build.mjs`: PASS (`dist/`, 252 deterministic files).
- `node scripts/deploy-dry-run.mjs`: PASS (252 verified artifact files, no external write).
- Desktop `1280x800` & Mobile `390x844` Browser QA on `http://127.0.0.1:4174`: PASS (0 console errors, 0 failed network requests, smooth Dashboard Row 2 scroll on desktop & mobile, anchor landings `#membership-tiers`/`#membership-form`/`#space-rental-form` verified with ~56px desktop / ~45px mobile clearance).
- Live public Vercel production verification (`dpl_2cXv7VfBbcyS4S5fvHgGGmiUWZzE`, `READY` at `https://properworks.vercel.app`): PASS (anonymous HTTP `200` on `/`, `/dashboard/`, `/api/weather/`, `/api/car-of-the-month/`, `/api/events/` with `application/json; charset=utf-8`).

## Remaining Notes / Next Action

- Ready to share `https://properworks.vercel.app` directly with the Properworks Kediri client for review.
- Real workshop address, WhatsApp number, verified pricing/warranty terms remain pending G2 (`docs/spds/01-discovery/CLIENT_REQUIREMENTS_VALIDATION_v2.5.md`).
- Phase 2 backend / Properworks OS integration (connecting `POST /api/*` to persistent booking storage & WhatsApp notification workflow) awaits G2/G3 sign-off.
