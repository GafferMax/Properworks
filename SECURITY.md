# Security Policy — `corporate/properworks`

## Scope & Data Handling

- This capsule serves public static web assets and local non-persistent form validation handlers.
- **No secrets or credentials** are stored in the repository, `project.contract.json`, `Dockerfile`, or `.agents/`.
- **No PII persistence:** Local `POST /api/membership-signup-form/` and `POST /api/space-rental-form/` handlers validate fields in memory, enforce a 64 KB payload cap (`413`), 2,000-character field cap, bounded in-memory rate limiting (`429`, max 1,000 buckets, proxy headers trusted only when `VERCEL=1` or `TRUST_PROXY=1`), and `secret_field` honeypot rejection. They never write submissions to disk or log personal fields.
- **HTTP security headers:** Both `src/server-app.mjs` and `vercel.json` emit `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **Path traversal & static allowlist:** `src/server-app.mjs` restricts static reads to explicit public prefixes (`_astro/`, `fonts/`, `images/`, `videos/`, `favicon.svg`, `robots.txt`, `sitemap.xml`), rejects symlinks, null bytes, and parent-directory escapes, and blocks direct reads of capsule metadata (`package.json`, `server.js`, `.agents/`).
- **Container hardening:** `Dockerfile` pins `node:24-alpine3.22` by SHA-256 digest, executes as non-root `USER node`, and `.dockerignore` excludes `.git`, `.astro`, `node_modules`, `dist`, `docs`, `sources`, `tests`, and `*.md`.

## Escalation

- Adding external APIs, form delivery webhooks, databases, or third-party credentials requires `R2`/`R3` review and explicit Gaffer approval before production activation.
