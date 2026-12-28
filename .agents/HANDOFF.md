# HANDOFF

## Current State

- `projects/corporate/properworks` (`corporate/properworks`, branch `docs/properworks-tech-debt`) completed the 12 approved quick fixes from `docs/TECH-DEBT.md` (items 1, 2, 3, 4, 5, 6, 7, 9, 11, 12, 13, 34):
  - **Code parity & test reliability (items 5, 9, 34):** Ported dead-code removal from GitHub `main` (`bec8daf1`); fixed the 22:00–24:00 WIB test-clock flake in `seedPhase4Fixture`; made `server-routes.test.mjs` always rebuild `dist/`; wrapped `standalone-contract.test.mjs` tamper checks in `try/finally` cleanup.
  - **Public forms & dashboard correctness (items 1, 2, 4, 6, 11, 12):** Unsaved public form submissions return honest `503` with `@properworks.id` notice and never show false success; `InvoicesView` blocks finalizing unsaved edits and accepts `step={1}`; `GET /api/os/payments` filters by WIB date range via `listPayments` and `loadPaymentsRange` splits at 300; `trend()` and `Overview`/`Charts` handle period switches safely without out-of-bounds crashes; staff action buttons (`canRescheduleBooking`, `canStartWork`, `canSaveQc`), two-step WO cancel in `WorkOrdersView`, and the workshop AI shortcut align with server rules; removed the unsaved check-in notes field (`ciNotes`).
  - **Container storage, error logging & AI privacy (items 3, 7, 13):** `Dockerfile` mounts `/data` with `PW_DATA_DIR=/data` and `VOLUME ["/data"]`, and `resolveDbPath` refuses `$TMPDIR` fallback in production; added `src/os/log.mjs` (non-throwing `logUnexpectedError`) for `os.router`, `public.reservation` (logging 500+ while masking 500 internals), and `os.agent` (logging only error name, safe code, and stack frames for foreign errors, keeping `LlmProviderError` messages); `redactPiiForLlm` removes names and plates from known name/plate fields (`[REDACTED_NAME]`, `[REDACTED_PLATE]`) and replaces non-empty customer note fields (`guest_notes`, `guestNotes`, `pickup_notes`, `pickupNotes`) whole with `[REDACTED_NOTE]`, while staff-typed free text is not cleaned.

## Verification Evidence

- **Capsule gates:** `lint` PASS (`111` files, `0` errors), `typecheck` PASS (`92` files, `0` errors), `test` PASS (`195/195`, `0` fail, `0` skip), `build` PASS (`10` pages, `129` deterministic files), `deploy-dry-run` PASS (`129` verified artifacts).
- **Docker persistence check:** Verified throwaway build & volume persistence across container replacement (`GET /api/os/auth/me` → `401`, `/data/properworks.sqlite` preserved).
- **Browser QA:** Checked locally with Playwright (Chromium, desktop size, synthetic data). On `fed6b824`: public forms, check-in, QC and approval buttons, invoice guard, payment range, charts with slow responses. On `dfb313ab`: work order cancel with a late response from another work order, `/os/` reschedule and start buttons, workshop AI shortcut in manual fallback mode. Not checked: phone size, a live AI provider.

## Remaining Notes / Next Action

- **G2 / G3 Operational Blockers:** 16 `BELUM_ADA` client business data items (`docs/spds/01-discovery/CLIENT_DATA_RESPONSE_2026-12-27.md`) plus live `PW_AI_API_KEY` & Node 24/Docker staging host provisioning (`R3`, requires explicit Gaffer authorization).
- **Online preview notice:** The Vercel preview continues to serve the previous build (including the old form response) until Gaffer explicitly authorizes a deploy (`R3`).
- **Remaining tech debt:** Items 15, 16, 17 (launch blockers), 8, 10, 14, 19–23 (clean-ups), and 18, 24–33 remain open in `docs/TECH-DEBT.md`.
