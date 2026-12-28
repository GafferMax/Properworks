# Data & API Contracts — `corporate/properworks`

## 1. Public Read-Only JSON Fixtures (`api/`)

| Endpoint | Disk Fixture | Contract Shape |
| --- | --- | --- |
| `GET /api/weather/` | `api/weather` | `{ location, region, country, is_day, condition, condition_code, temperature, last_updated }` |
| `GET /api/events/` | `api/events` | `{ events: Array<{ id, title, startDate, details?, description?, imageSrc?, postponed?, cta?: { url?, label? } }> }` |
| `GET /api/car-of-the-month/` | `api/car-of-the-month` | `{ car: { id, name, make, month, imageSrc, imagePosition?: { xPercent, yPercent } } }` |

## 2. Public Form Endpoints

Both endpoints enforce a 64 KB body cap (`413`), 2,000-character per-field limit, bounded rate limiting (`429`, 20 req/min/client, max 1,000 buckets), and `secret_field` honeypot rejection:

- `POST /api/membership-signup-form/` — Consultation intake (`name`, `email`, `phone`, `contact_preference`, optional `membership_tier`).
- `POST /api/space-rental-form/` — Reservation request (`name`, `email`, `phone`, `contact_preference`, `rental_space`, `event_date`, `guest_count`, `event_desc`, optional `preferred_time`, `referral_channel`, `pickup_requested`, `delivery_requested`, `pickup_notes`). On the Node 24 OS runtime, valid requests persist as `status = 'pending'` in SQLite and return a booking reference code; on stateless Vercel handlers (`api/*.js`), requests are validated without DB writes.

## 3. Properworks OS SQLite Schema (Migrations `v1`–`v7`)

Stored in a local SQLite WAL file (`PW_DB_PATH`, or `data/properworks.sqlite` in dev, or `${PW_DATA_DIR}/properworks.sqlite` when running from extracted `dist/` — Docker sets `PW_DATA_DIR=/data` on `VOLUME ["/data"]`, and production mode refuses to fall back to `$TMPDIR` when neither `PW_DATA_DIR` nor `PW_DB_PATH` is set):

- **v1 (Foundation):** `schema_migrations`, `users`, `sessions`, `services`, `audit_logs`
- **v2 / v3 (Booking & CRM):** `customers` (with `promo_opt_out`), `vehicles`, `bookings` (with `referral_channel`, manual `pickup_requested`, `delivery_requested`, `pickup_notes`), `booking_contact_logs`
- **v4 (Operations & Finance):** `work_orders` (status, approval, JSON `qc_checklist`, handover), `invoices` (`draft` / `final` / `void`, immutable sequential `INV-PW-YYYYMM-NNNN`, `external_pos_reference`, line items), `payments` (`cash` / `transfer` / `qris` / `other`, idempotency key, auditable void)
- **v5 (Knowledge & AI Agent):** `knowledge_articles` (versioned SOP/FAQ with `verified_by_pic` flag), `agent_logs` (strictly PII-free usage & guardrail telemetry)
- **v6 (Follow-up):** `customer_contact_logs` (who contacted which customer, channel, fixed outcome, optional note; the note is never written to `audit_logs` or sent to the AI Agent)
- **v7 (Arrival condition):** `arrival_scratches`, `arrival_dents`, `arrival_belongings` on `work_orders` (optional free text, recorded at check-in, or added by a repeated check-in while the job is still `checked_in` and has no condition yet), plus `arrival_recorded_by_user_id` and `arrival_recorded_at`

Aftercare text is an ordinary knowledge article with the fixed slug `perawatan-<service code>` (`perawatan-pw-wash`, `perawatan-pw-detail`, `perawatan-pw-coat`, `perawatan-pw-ppf`). The printed service record shows it only after the PIC has verified the article.

## 4. Backup, Client Storage & Privacy Boundaries

- **Offline backups:** Owner-only `POST /api/os/backups`, `GET /api/os/backups`, and `POST /api/os/backups/restore` create and verify hot SQLite snapshots (`v1`–`v7` schema compatible), alongside CSV exports and invoice PDF/Print outputs.
- **Client storage:** `sessionStorage["pw_weather_v2"]` caches public weather responses for 10 minutes; Staff OS auth uses an `HttpOnly`, `SameSite=Lax` session cookie.
- **SPDS v2.5 truthfulness & G2 boundary:** Seeded records are strictly synthetic (`DATA DEMO (SINTETIS — Menunggu G2)`). No real customer PII, credentials, `.sqlite` databases, or `.env` files are committed to git.
