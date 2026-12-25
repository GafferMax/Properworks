# Capsule Source (`src/`)

Capsule-owned server logic for `corporate/properworks`:

- `server-app.mjs`: Pure Node.js 24 HTTP request handler serving the 8 preserved static routes, static `_astro/`, `fonts/`, and `videos/` assets (including HTTP `Range` support for MP4), the 3 JSON `GET /api/*` fixtures, and bounded/validated local `POST` handlers for the membership signup and space rental forms.
