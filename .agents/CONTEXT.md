# CONTEXT

- Purpose: Properworks Autodetailing Kediri corporate web capsule — rebranded Bahasa Indonesia prototype (aligned with SPDS v2.5) preserving the captured Astro/React/Swup/GSAP/Lenis visual architecture, CSS tokens (`_astro/logo.BK1cuTto.css`), and motion choreography.
- Human owner: Gaffer (dr. Ferdi Iskandar). Default risk: R1 (`project.contract.json`).
- Stack: Node.js 24, dependency-free capsule HTTP server (`server.js` + `src/server-app.mjs`) plus Vercel Serverless form handlers (`api/membership-signup-form.js`, `api/space-rental-form.js`), pre-built Astro v6.1.9 / React 19.2.5 / Swup 4.8.3 / GSAP 3.15.0 / Lenis 1.3.23 static bundles; served locally on `http://127.0.0.1:4174` and deployed via Git auto-publish to `https://properworks.vercel.app`.
- Contract and commands: `project.contract.json`; exact commands are in `AGENTS.md` ("Exact commands"). `lint` and `typecheck` are explicitly not applicable.
- Protected areas: Keep `_astro/logo.BK1cuTto.css` untouched, enforce SPDS v2.5 factual truthfulness (no fabricated address, WA, pricing, or scratch-proof claims before G2), zero monorepo root coupling, zero npm dependencies/lockfile/secrets, and exclude internal `docs/spds/` from public GitHub exports.

This folder is tracked and publishes with the capsule. Treat it as public: no secrets,
credentials, tokens, phone numbers, messaging identifiers, personal data, or database dumps.
Name environment variables, never their values.
