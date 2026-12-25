# DECISIONS

## 2026-12-25 — Capsule activation with 1:1 template preservation first

- **Context:** Gaffer confirmed that `projects/corporate/properworks` will become an official SAFRS project capsule and must first reproduce the captured 363 Car & Social Club design template 1:1 before any copy, visual, or brand customization begins.
- **Decision:** Adopt the dependency-free standalone Node.js 24 capsule pattern (mirroring `corporate/portfolio-dna`) with `project.contract.json`, deterministic `dist/` build + SHA-256 manifest, pinned `Dockerfile`, dedicated port `4174`, and local JSON/form endpoints in `src/server-app.mjs` so all 8 routes and interactive islands run 1:1 with zero external dependencies.
- **Consequences:** All captured HTML/CSS/JS/media assets stay untouched during Phase 1; standalone extraction verification (`pnpm project:verify corporate/properworks`) works completely offline.

## 2026-12-25 — Phase 2 front-end rebrand to Properworks Kediri (copy, text & images only)

- **Context:** Following `docs/spds` (Properworks OS v2.5) and Gaffer's explicit instruction to update only front-end copy, text, and non-detailing images while strictly preserving original layout, CSS tokens, typography, and GSAP/Swup/Lenis/Tempus motion choreography.
- **Decision:** Rebranded all 8 HTML routes, SVG monogram (`PW`), `favicon.svg`, React island labels, `api/weather` (Kediri, Jawa Timur), `api/car-of-the-month`, and server form messages into Bahasa Indonesia aligned with SPDS v2.5 (4 core services: Premium Wash, Detailing, Nano Ceramic Coating, PPF; ~4 years in Kediri; pending guest reservation with manual staff confirmation; no unverified prices, addresses, or scratch-proof claims). Replaced non-detailing social-club images (bar, golf/racing sims, boardroom, catering, ice cream truck) with 6 bespoke dark-luxury detailing photographs under `images/properworks-*.jpg`.
- **Consequences:** Original layout, CSS (`_astro/logo.BK1cuTto.css`), grid geometry, and motion choreography remain 100% intact. Real owner-authorized workshop photography and confirmed address/WhatsApp contact details remain swap-ready pending G2 sign-off.

## 2026-12-25 — Replace all page imagery with real Properworks media from `sources/`

- **Context:** Gaffer provided 9 authentic studio detailing photographs (17 files including 768w/1536w/2304w `.webp` variants and 5 high-resolution `.png` files) in `sources/` and instructed using them across the website while keeping the original layout and animations intact.
- **Decision:** Copied all 17 source media files into `images/` with URL-safe names (`01-pearl-*.webp`, `02-jimny-*.webp`, `03-rear-*.webp`, `04-door-*.webp`, `pw-bmw-polisher.png`, `pw-masked-fender.png`, `pw-graphite-door.png`, `pw-tech-polishing.png`, `pw-hand-coating.png`), removed the 6 temporary AI placeholder JPEGs, and mapped all 49 `<img>` slots across all 8 HTML routes plus `api/car-of-the-month` to these real Properworks photos.
- **Consequences:** Zero legacy 363sudbury photos and zero AI placeholder images remain in any HTML page or API showcase; responsive `srcset` is preserved for the 4 multi-resolution `.webp` assets.

## 2026-12-25 — Replace background video with upscaled 1920x1080 HD Properworks loop

- **Context:** Gaffer supplied a vertical `1080x1920` Properworks workshop video (`FDownloader.net-1431702888502281-(1080p).mp4`) and requested upscaling and adapting it into a Full HD widescreen website background video.
- **Decision:** Curated 4 pure detailing/PPF/coating/mirror-reflection segments (excluding end-card, bottom watermark, and visible license plate frames), reframed to 16:9 (`1080x608`), denoised (`hqdn3d`), upscaled via Lanczos (`1920x1080`), micro-sharpened (`unsharp`), dark-luxury color graded (`eq` + static `vignette`), and encoded as a muted 20.4s `30 fps` H.264 High `bt709` `+faststart` MP4 at `videos/background-video.mp4`.
- **Consequences:** Zero legacy 363sudbury video footage remains anywhere in the capsule; hero background and dashboard backdrop now feature authentic Properworks detailing footage in Full HD 16:9.

## 2026-12-25 — Subtle `/dashboard/` signature polish, prototype badge, and Vercel auto-publish configuration

- **Context:** Gaffer approved subtle visual differentiation on `/dashboard/`, requested a top-left `PROTOTYPE By Sentra Artificial Intelligence` badge, and authorized pushing the standalone capsule to `https://github.com/GafferMax/Properworks` with Vercel auto-publish readiness.
- **Decision:** Added scoped `<style data-pw-dashboard="">` to `dashboard/index.html` (hairline glass borders, `01`–`06` technical index tags, 4-service capability pills, top scrim on `Sorotan Workshop`, inverted acid-lime `Reservasi Jadwal` CTA), mounted a persistent top-left `PROTOTYPE | By Sentra Artificial Intelligence` badge outside `#swup` on all 8 HTML routes, added `vercel.json` + dependency-free Vercel Serverless Functions (`api/membership-signup-form.js`, `api/space-rental-form.js`) + standalone `.gitattributes` (no LFS pointers), and exported the standalone capsule (excluding `dist/`, `sources/`, `_ext/`, and internal `docs/spds/`) to `GafferMax/Properworks` `main`.
- **Consequences:** Both local/Docker SAFRS capsule execution (`node server.js`, 87/87 tests) and Vercel Git auto-publish (`node scripts/build.mjs` -> `dist/` + `api/*.js`) work from the exact same dependency-free repository with zero npm packages.

## 2026-12-25 — Eliminate all cross-page image redundancy (50 unique photos for 50 slots)

- **Context:** Gaffer flagged that reusing 12 photos across 49 HTML image slots felt redundant across pages, and asked for distinct multi-angle studio visuals preserving the exact same dark-luxury Properworks vibe.
- **Decision:** While cloud `gemini-nano-banana-3` returned `HTTP 503` (zero capacity), produced 38 additional unique dark-luxury visuals locally with unified studio color grading: 6 existing Nano Banana dark-luxury studio scenes (`pw-ai-*.webp`), 14 distinct watermark-free/plate-free angles extracted from the authentic Properworks Hyundai Palisade studio video (`pw-vid-*.webp`, AI-upscaled 4x via `realesrgan-x4plus` on AMD RX 6750 XT), and 18 editorial macro/alternate-framing shots (`pw-mac-*.webp`, GPU AI-upscaled). Mapped all 50 slots (49 HTML `<img>` + `api/car-of-the-month`) 1-to-1 with 0 duplicates across the entire website.
- **Consequences:** Every single image slot across all 8 routes now shows a unique angle/subject while keeping the exact obsidian-charcoal + linear LED studio vibe and fast `.webp` payloads.

## 2026-12-26 — Real-ESRGAN Vulkan Full HD video, tack-sharp photo swaps, kinetic hero, Dashboard Row 2, and public Vercel release

- **Context:** Gaffer rejected the initial Lanczos video upscale as pixelated, flagged motion-blur frames on `Alur Reservasi Tanpa Akun`, requested a 4-headline 2026 kinetic hero on `/` plus a Row 1-matched scrollable Row 2 (`07 Kota Kediri`, `08 Lokasi Garage`, `09 Review Google`, `10 Alur Studio`) on `/dashboard/`, and authorized disabling Vercel SSO Deployment Protection and squashing public repo history under `GafferMäx` + `Gravity`.
- **Decision:** Replaced `videos/background-video.mp4` with a Real-ESRGAN Vulkan (`realesr-animevideov3`) 2x GPU-upscaled and supersampled `1920x1080` 24fps H.264 High loop (`14.17s`, `18.02 MB`, CRF 15, `bt709`), replaced all 8 soft/motion-blur frames with tack-sharp studio visuals, added pure-CSS `@keyframes pwKineticSlide` hero headlines on `/` and Row 1-matched scrollable Row 2 on `/dashboard/`, added trailing-slash JSON `Content-Type` headers in `vercel.json` + automated Vercel handler tests, disabled `ssoProtection` on `prj_p4GsHrZBwIGxRm2MoYmRYbMB2DoA` for public client preview at `https://properworks.vercel.app`, and squashed `GafferMax/Properworks` (`main`) into clean history under `GafferMäx` (`Co-Authored-By: Gravity`).
- **Consequences:** Clients can open `https://properworks.vercel.app` directly without Vercel login, trailing-slash `/api/*/` endpoints serve explicit `application/json`, and both local/Docker and Vercel builds stay verified by the automated test suite.

## 2026-12-26 — Unified smooth scrolling refactor (`_astro/pw-scroll.css`, IntersectionObserver, Single Active Lenis Arbiter)

- **Context:** Full smooth-scrolling audit identified 60–120Hz `getBoundingClientRect()` rAF polling in `_astro/text-shine.DS7ETHJz.js`, dual Lenis instances fighting over `window` wheel events, CSS `scroll-behavior: smooth` conflicting with Lenis interpolation, Swup anchors bypassing Lenis with zero `scroll-margin-top`, `Ft()` Swup hook accumulation leaks, layout-mutating `width`/`height` reveals, and missing global `prefers-reduced-motion` support.
- **Decision:** Added capsule-owned `_astro/pw-scroll.css` (keeping `_astro/logo.BK1cuTto.css` untouched) with `scroll-margin-top`, `scroll-behavior: auto`, `overscroll-behavior-y: contain`, gated `will-change: clip-path`, and `@media (prefers-reduced-motion: reduce)`; refactored `_astro/text-shine.DS7ETHJz.js` to `IntersectionObserver` with Swup cleanup; implemented Single Active Lenis Arbiter (`scrollHeight > clientHeight + 1` guard + `.pw-dash-scroll` `overflow-x: clip`), unified Swup+Lenis anchor/top scrolling, pure-transform reveals, debounced parallax resize, and single global `Ft()` hook registration in `_astro/layout...RsnrELP9.js`; added regression tests bringing suite to 90/90 passing.
- **Consequences:** Desktop (`1280x800`) and mobile (`390x844`) scrolling and anchor navigation (`#membership-tiers`, `#membership-form`, `/rent-the-space/#space-rental-form`, Dashboard Row 2) operate smoothly with zero console errors, zero rAF layout thrashing, and full `prefers-reduced-motion` compliance.
