# Capsule Tests (`tests/`)

Run all 9 test suites from `projects/corporate/properworks`:

```bash
node scripts/pnpm.mjs run test
```

(Uses `node --test --test-concurrency=1`: `server-routes.test.mjs` and `standalone-contract.test.mjs` rebuild the shared `dist/` that four OS suites read. See "Why the suite runs one file at a time" in `docs/testing.md`.)

- `capsule-paths.test.mjs` — Required SAFRS paths, standalone toolchain, and 50/50 unique studio image asset audit.
- `server-routes.test.mjs` — Public & internal routes, `301` redirects, security headers, MP4 Range `206`, JSON/POST handlers, path-traversal guards, Vercel serverless handlers, and Modern Web Guidance typography guards.
- `standalone-contract.test.mjs` — `project.contract.json`, pinned `Dockerfile`, deterministic `dist/` build, isolated `dist/server.js` smoke (`/`, `/dashboard/overview/`, `/api/os/auth/me`), and tamper detection in `deploy-dry-run.mjs`.
- `os-phase1-foundation.test.mjs` — SQLite foundation, auth sessions, RBAC, audit logs, and hot backup/restore (`U11`).
- `os-phase2-booking-crm.test.mjs` — Booking queue, walk-in intake, manual calendar, contact logs, and CRM (`U01`–`U06`).
- `os-phase2b-client-alignment.test.mjs` — Verified workflows, referral/pickup fields, technician PII redaction, and SPDS v2.5 truthfulness guards.
- `os-phase3-wo-invoice-payment.test.mjs` — Work Orders, QC, handover, Draft/Final immutable invoices, binary PDF/Print HTML, manual payments, and revenue analytics (`U07`–`U09`).
- `os-phase4-dashboard-agent.test.mjs` — Operational summary (`U10`), PIC Knowledge Base (`v5`), and read-only Internal AI Agent guardrails (`U14a`–`U14c`).
- `os-feature-ideas.test.mjs` — Chat fallback for unsaved forms, owner go-live setup, pickup/delivery on jobs, new-booking counter, follow-up list (`v6`), arrival condition (`v7`), and the service record.
