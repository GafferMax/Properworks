# CONTEXT

- Purpose: Properworks Autodetailing Kediri corporate web capsule — source-first v2 Astro 5 web application (aligned with SPDS v2.5) with dark-luxury automotive detailing art direction, semantic Indonesian routes, and smooth Swup/GSAP/Lenis choreography.
- Human owner: Gaffer (dr. Ferdi Iskandar). Default risk: R1 (`project.contract.json`).
- Stack: Node.js 24 + pnpm standalone capsule (`pnpm-lock.yaml`, `pnpm-workspace.yaml`), Astro 5.18, TypeScript, Tailwind CSS v4, React 19 islands, Swup 4, GSAP 3, Lenis 1.3, Biome 1.9.4; served locally on `http://127.0.0.1:4174` via `server.js` + `src/server-app.mjs` and configured for Vercel static + serverless (`vercel.json` + `api/*.js`).
- Contract and commands: `project.contract.json`; exact commands are in `AGENTS.md` ("Exact commands"). All 7 lifecycle stages (`install`, `lint`, `typecheck`, `test`, `build`, `run`, `deployDryRun`) are active and verified.
- Protected areas: Maintain SSOT content in `src/content/properworks.ts` (50/50 unique studio images under `public/images/`), enforce SPDS v2.5 factual truthfulness (no fabricated address, WA, pricing, warranty years, scratch-proof claims, or unverified star ratings before G2), zero monorepo root coupling, zero committed secrets, and exclude internal `docs/spds/` and `docs/FEATURE-IDEAS.md` from public GitHub exports.

This folder is tracked and publishes with the capsule. Treat it as public: no secrets,
credentials, tokens, phone numbers, messaging identifiers, personal data, or database dumps.
Name environment variables, never their values.
