# Testing & Verification — `corporate/properworks`

## Capsule-Local Verification Sequence

Run from `projects/corporate/properworks`:

```bash
node scripts/install.mjs
node scripts/pnpm.mjs run typecheck
node scripts/pnpm.mjs run lint
node scripts/build.mjs
node scripts/pnpm.mjs run test
node scripts/deploy-dry-run.mjs
```

### Automated Test Suites (`252` tests via `node --test --test-concurrency=1`)

1. `tests/capsule-paths.test.mjs` — Verifies required SAFRS files, Astro source tree, standalone toolchain, legacy `_astro/` purge, and 50/50 unique studio image mapping with zero orphaned images in `public/images/`.
2. `tests/server-routes.test.mjs` — Verifies all 8 canonical public routes, 7 `301` legacy redirects including `/os/`, `/dashboard/overview/` (`noindex`, security headers), `/sitemap.xml` & `/robots.txt`, SPDS truthfulness, HTTP `206` MP4 Range streaming, JSON fixtures, POST validation/rate-limiting, path-traversal guards, Vercel serverless handlers, and Modern Web Guidance typography invariants (no root `font-size` override, no `px` font-size, no sub-`0.75rem` text, no pure-`vw` `clamp()`, `<meta name="text-scale" content="scale">` across pages & invoice print HTML).
3. `tests/standalone-contract.test.mjs` — Validates `project.contract.json`, pinned `Dockerfile`, deterministic `dist/` build output, isolated `dist/server.js` HTTP smoke (`/`, `/dashboard/overview/`, `/api/os/auth/me`), and tamper rejection in `scripts/deploy-dry-run.mjs`.
4. `tests/os-phase1-foundation.test.mjs` — SQLite migrations, synthetic seeding & production seed guard, auth sessions, CSRF, RBAC (`owner`/`staff`/`technician`), audit logs, and hot backup/restore (`U11`).
5. `tests/os-phase2-booking-crm.test.mjs` — Public & walk-in booking persistence, WIB time handling, pending queue transitions, manual WA contact logs, multi-day calendar, and CRM/vehicle/consent (`U01`–`U06`).
6. `tests/os-phase2b-client-alignment.test.mjs` — Verified Wash/Coating/PPF workflows, G2 readiness gaps, `referral_channel` & manual pickup notes with technician PII redaction, and SPDS truthfulness guards.
7. `tests/os-phase3-wo-invoice-payment.test.mjs` — Atomic check-in Work Orders, approval/QC/handover gates, Draft/Final immutable invoices, binary `%PDF-1.4` & Print HTML, manual full/partial payments with overpay/duplicate guards, voiding, and dashboard revenue analytics (`U07`–`U09`).
8. `tests/os-phase4-dashboard-agent.test.mjs` — Operational summary (`U10`), PIC Knowledge Base CRUD (`v5`), and read-only Internal AI Agent (`U14a`–`U14c`) including 6 allowlisted RBAC tools, draft-only handoffs, opt-out guard, `CLIENT_DATA_GAPS` honest refusal, prompt-injection block, PII redaction, budget limit, and `fallback_manual` mode.
9. `tests/os-feature-ideas.test.mjs` — Chat fallback for public forms, first-owner command, passwords, forgotten-password recovery and prices, pickup/delivery on jobs, new-booking count, follow-up list and contact log (`v6`), arrival condition (`v7`), the printable service record, and the staff dashboard rules (who sees which screen, login and sign-out, booking links and search, late jobs, AI drafts, contact notes that leave typed booking changes alone, no old `/os/` screen).

## Standalone Extraction Verification

From the monorepo root (or a clean worktree without unrelated untracked projects):

```bash
pnpm project:status corporate/properworks
pnpm project:verify corporate/properworks
```

Note: always pass `--test-concurrency=1` when running `server-routes.test.mjs` alongside `standalone-contract.test.mjs`, because `standalone-contract.test.mjs` rebuilds `dist/` during deterministic tamper tests.
