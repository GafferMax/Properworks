# Data & API Contracts — `corporate/properworks`

## Read-Only JSON Fixtures (`api/`)

| Endpoint | Disk Fixture | Contract Shape |
| --- | --- | --- |
| `GET /api/weather/` | `api/weather` | `{ location, region, country, is_day, condition, condition_code, temperature, last_updated }` |
| `GET /api/events/` | `api/events` | `{ events: Array<{ id, title, startDate, details?, description?, imageSrc?, postponed?, cta?: { url?, label? } }> }` |
| `GET /api/car-of-the-month/` | `api/car-of-the-month` | `{ car: { id, name, make, month, imageSrc, imagePosition?: { xPercent, yPercent } } }` |

## Local Form Endpoints (Non-Persistent)

Both endpoints accept `multipart/form-data` (plus URL-encoded/JSON for testing), enforce a 64 KB
body limit, reject non-empty `secret_field` honeypots, and return JSON matching
`_astro/use-form-submit.qtFj_tGi.js`:

- **Success (`200`):** `{ "message": { "messageHeader": string, "messageBody": string } }`
- **Error (`400` / `413`):** `{ "message": string }`

### Required Fields
- `POST /api/membership-signup-form/`: `name`, `email`, `phone`, `contact_preference` (optional: `membership_tier`)
- `POST /api/space-rental-form/`: `name`, `email`, `phone`, `contact_preference`, `rental_space`, `event_date`, `guest_count`, `event_desc`

## Client Storage & Privacy

- `sessionStorage["weather"]`: caches the weather response for 10 minutes after `last_updated`.
- `window.__STORES__`: in-memory pub/sub map holding `dashboard: { open: boolean }`.
- No database, no cookies, no server-side PII storage, and no secrets exist in this capsule.
