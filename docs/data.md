# Data & API Contracts — `corporate/properworks`

## Read-Only JSON Fixtures (`api/`)

| Endpoint | Disk Fixture | Contract Shape |
| --- | --- | --- |
| `GET /api/weather/` | `api/weather` | `{ location, region, country, is_day, condition, condition_code, temperature, last_updated }` |
| `GET /api/events/` | `api/events` | `{ events: Array<{ id, title, startDate, details?, description?, imageSrc?, postponed?, cta?: { url?, label? } }> }` |
| `GET /api/car-of-the-month/` | `api/car-of-the-month` | `{ car: { id, name, make, month, imageSrc, imagePosition?: { xPercent, yPercent } } }` |

## Local Form Endpoints (Non-Persistent)

Both endpoints accept `multipart/form-data` (plus URL-encoded/JSON for testing), enforce a 64 KB
body limit (`413`), 2,000-character per-field length cap, bounded in-memory rate limiting (`429`,
20 requests/minute/client, max 1,000 buckets), and reject non-empty `secret_field` honeypots.
Responses match `src/components/islands/ConsultationForm.tsx` and `BookingForm.tsx`:

- **Success (`200`):** `{ "message": { "messageHeader": string, "messageBody": string } }`
- **Error (`400` / `413` / `429`):** `{ "message": string }` (localized Bahasa Indonesia messages)

### Required Fields
- `POST /api/membership-signup-form/`: `name`, `email`, `phone`, `contact_preference` (optional: `membership_tier`)
- `POST /api/space-rental-form/`: `name`, `email`, `phone`, `contact_preference`, `rental_space`, `event_date`, `guest_count`, `event_desc`

## Client Storage & Privacy

- `sessionStorage["pw_weather_v2"]`: caches the weather response for 10 minutes in `WeatherDisplay.tsx`.
- No database, no cookies, no server-side PII storage, and no secrets exist in this capsule.
