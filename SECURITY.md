# Security Policy — `corporate/properworks`

## Scope & Data Handling

- **No committed secrets or real PII:** No credentials, API keys, `.env` files, or real customer databases exist in git. `.gitignore` and `.dockerignore` explicitly block `.env*`, `*.key`, `*.pem`, `*.sqlite*`, `/data/`, and local AI tool folders (`.claude/`, `.codex/`, `.cursor/`, `.gemini/`, `.qoder/`, `.superpowers/`, `docs/superpowers/`).
- **Public form controls:** `POST /api/membership-signup-form/` and `POST /api/space-rental-form/` enforce a 64 KB payload cap (`413`), 2,000-character field cap, bounded in-memory rate limiting (`429`, max 1,000 buckets, proxy headers trusted only when `VERCEL=1` or `TRUST_PROXY=1`), and `secret_field` honeypot rejection.
- **Properworks OS Authentication, CSRF & RBAC:**
  - Passwords use salted `crypto.scryptSync` + constant-time comparison (`timingSafeEqual`).
  - Sessions use `HttpOnly`, `SameSite=Lax` cookies (plus `Secure` in production) and server-side SQLite session records.
  - Mutating `/api/os/*` requests require CSRF header verification (`X-Requested-With: ProperworksOS` and same-origin checks).
  - Server-side RBAC strictly isolates `owner`, `staff`, and `technician` roles (`technician` receives `403` on financial/invoice/payment/user/backup endpoints and redacted guest PII on bookings/summary).
  - Production mode (`NODE_ENV=production`) blocks default demo passwords unless `PW_SKIP_SEED=1` or an explicit `PW_DEMO_PASSWORD` (>= 10 characters) is configured.
- **Internal AI Agent Guardrails (`D32`):**
  - Strictly read-only allowlisted tools (zero autonomous DB writes, zero automatic WhatsApp sending).
  - Blocks prompt-injection patterns, isolates untrusted DB text in `<untrusted_data>` framing, redacts outbound PII/secrets before any external LLM request (phones, emails, secrets, known name and plate fields replaced with `[REDACTED_NAME]`/`[REDACTED_PLATE]`, and non-empty customer note fields `guest_notes`/`guestNotes`/`pickup_notes`/`pickupNotes` replaced whole with `[REDACTED_NOTE]`; staff-typed free text is not cleaned), logs only error name, safe code, and stack frames for foreign errors on the AI path, enforces monthly token budgets (`PW_AI_MONTHLY_TOKEN_BUDGET`), excludes `promo_opt_out = 1` customers from follow-up drafts, and writes PII-free telemetry to `agent_logs`.
- **HTTP security headers & path isolation:** Both `src/server-app.mjs` and `vercel.json` emit `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Internal routes (`/dashboard/overview/`, `/os/`) also emit `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`. Static reads are allowlisted and reject symlinks, null bytes, and traversal escapes.
- **Container hardening:** `Dockerfile` pins `node:24-alpine3.22` by SHA-256 digest, runs as non-root `USER node`, and `.dockerignore` excludes `.git`, `.agents`, all AI tool folders, `.env*`, `*.sqlite*`, `docs`, `tests`, and markdown files.

## Escalation

- Production deploys, DNS/domain cuts, real customer data activation, or live external LLM API keys require `R3` review and explicit Gaffer authorization.
