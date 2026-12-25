# HANDOFF

## Current State

- `projects/corporate/properworks` is active and verified as standalone SAFRS capsule `corporate/properworks` (risk `R1`, registered in `projects/corporate/AGENTS.md` and `projects/corporate/README.md`).
- Front-end rebrand to **Properworks Autodetailing Kediri** (Bahasa Indonesia, aligned with `docs/spds` v2.5) with **50/50 100% unique zero-redundancy studio visuals** across all 8 routes + `api/car-of-the-month`:
  - **12 real Properworks studio shoots** (29 responsive `.webp`/`.png` files) + **6 dark-luxury AI studio photos** (`pw-ai-*.webp`) + **14 distinct watermark-free angles extracted from the original Properworks Hyundai Palisade studio video** (`pw-vid-*.webp`, AI-upscaled 4x via Real-ESRGAN `realesrgan-x4plus` on AMD Radeon RX 6750 XT) + **18 distinct editorial macro/reframed studio perspectives** (`pw-mac-*.webp`, AI-upscaled on GPU) = **50 unique assets for 50 image slots (0 duplicates site-wide)** with unified dark-luxury studio color grading.
  - **AI-upscaled Full HD `1920x1080` widescreen Properworks background video** (`videos/background-video.mp4`, 14.17s, 24fps cinema, H.264 High, CRF 15, `10.66 Mbps`, `bt709`, muted, `+faststart`, 18.02 MB): pre-deblocked & debanded, upscaled 2x via **Real-ESRGAN Vulkan (`realesr-animevideov3`)** on AMD Radeon RX 6750 XT to `2160x1216`, then supersampled to `1920x1080` with anti-banding micro-grain.
- **Dashboard subtle signature differentiation (`dashboard/index.html`):** scoped `<style data-pw-dashboard="">` adding frosted glass hairline borders with `#eaff00` hover glow, monospace `01`–`06` technical index tags + live Kediri dot, 4-service pills (`Wash`, `Detailing`, `Coating`, `PPF`), top gradient scrim on `Sorotan Workshop`, inverted acid-lime primary CTA card on `Reservasi Jadwal` (`06`), plus a scrollable Row 2 (`07 Kota Kediri`, `08 Lokasi Garage` dark tactical map, `09 Review Google`, `10 Alur Studio`) matching the exact Row 1 bento glass-card language (`bg-black/50`, `rounded-md`, `gap-0.5`, yellow icon badges, animated outward arrows).
- **Home kinetic sliding hero (`index.html`):** 4 rotating headlines (`Presisi untuk Setiap Detail`, `Kilap Terukur, Proteksi Nyata`, `Standar Studio untuk Mobil Anda`, `Dirawat Teliti, Terjaga Lama`) with zero-gap 2026 kinetic vertical mask-slide + optical blur-to-sharp CSS animation and synchronized acid-lime progress bars.
- **Global top-left prototype badge:** persistent `PROTOTYPE | By Sentra Artificial Intelligence` badge placed in the top-left gutter outside `#swup` across all 8 HTML routes.
- **Vercel auto-publish ready:** added `vercel.json` (`outputDirectory: "dist"`, `buildCommand: "node scripts/build.mjs"`, trailing-slash `/api/*/` rewrites, JSON & immutable asset headers), `.gitattributes` (`*.png binary`, no LFS pointers), and Vercel Serverless Functions (`api/membership-signup-form.js`, `api/space-rental-form.js`).
- Published standalone repository to `https://github.com/GafferMax/Properworks` (`main` @ `8e44272`, author `GafferMäx`, `Co-Authored-By: Gravity`) excluding `dist/`, `sources/`, `_ext/`, and internal `docs/spds/`.
- **Live Vercel Production Auto-Publish Verified:** Project `properworks` (`prj_p4GsHrZBwIGxRm2MoYmRYbMB2DoA`, team `Sentra Artificial Intelligence`) linked to `GafferMax/Properworks` (`main`), deployment `dpl_3PcufbaQQKZp7sFgbN7R51iYDYU6` = `READY` at `https://properworks.vercel.app` (verified HTTP 200 on `/`, `/dashboard/`, `/api/weather/`, `/api/car-of-the-month/`). Note: Vercel SSO Deployment Protection (`all_except_custom_domains`) is currently enabled per team default.

## Verification Evidence

- `node scripts/install.mjs`: PASS (Node 24.18.0, 26 runtime files).
- `node --test tests/capsule-paths.test.mjs tests/server-routes.test.mjs tests/standalone-contract.test.mjs`: PASS (87/87).
- `node scripts/build.mjs`: PASS (`dist/`, 251 deterministic files).
- `node scripts/deploy-dry-run.mjs`: PASS (251 verified artifact files, no external write).
- Direct Vercel Serverless Function check (`api/membership-signup-form.js`, `api/space-rental-form.js`): PASS (`200` on valid POST, `405` on GET).
- Browser visual QA on `http://127.0.0.1:4174/` (`/`, `/dashboard/`, `/about/`, `/vehicle-amenities/`, `/rent-the-space/`): PASS (0 console errors, 50/50 HTTP 200 images, HTTP 206 AI HD video, clean Row 2 bento parity & badge clipping).
- Live Vercel production verification (`dpl_3PcufbaQQKZp7sFgbN7R51iYDYU6`, `READY` at `https://properworks.vercel.app`): PASS (HTTP 200 on `/`, `/dashboard/`, `/api/weather/`, `/api/car-of-the-month/`).

## Remaining Notes / Next Action

- Confirm with Gaffer whether to disable Vercel SSO Protection (`all_except_custom_domains`) on `prj_p4GsHrZBwIGxRm2MoYmRYbMB2DoA` or bind a custom domain so clients can preview `https://properworks.vercel.app` publicly without Vercel login.
- Full session handoff recorded at `e:\Devops\monorepo\plans\handoffs\HANDOFF_properworks-capsule-vercel-publish_2026-12-26.md` (`Chain: standalone-118a78e7 seq 1`).
- Real workshop address, WhatsApp number, verified pricing/warranty terms remain pending G2 (`docs/spds/01-discovery/CLIENT_REQUIREMENTS_VALIDATION_v2.5.md`).
