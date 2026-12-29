# Properworks

<table width="100%">
<tr>
<td width="34%" align="center" valign="top">
  <img src="public/favicon.svg" width="56" height="56" alt="Properworks monogram" /><br />
  <sub><b>Properworks</b></sub><br />
  <sub>Corporate Web &amp; Workshop Operations</sub><br />
  <a href="https://sentrahai.com/"><sub>Sentra Artificial Intelligence</sub></a>
</td>
<td width="66%" valign="top">
  <sub><b><code>CORPORATE WEB &amp; LEAN WORKSHOP OS FOR PROPERWORKS AUTODETAILING KEDIRI</code></b></sub><br />
  <sub>Built for vehicle owners in Kediri booking structured detailing services and for workshop staff (owner, frontdesk, technician) managing reservations, work orders, QC, invoices, and manual payments.</sub><br />
  <sub><b>Lifecycle:</b> MVP v2.5 implemented &amp; locally verified (Phases 1–4); live business launch gated on G2 client data sign-off and G3 staging provisioning.</sub><br />
  <sub><b>Boundary:</b> No fabricated pricing, address, WhatsApp number, warranty terms, or star ratings prior to G2; proprietary paid commercial license.</sub><br />
  <img src="https://img.shields.io/badge/NODE-24-5B8CFF?style=flat-square" alt="Node 24" />
  <img src="https://img.shields.io/badge/TESTS-254%20PASSING-10B981?style=flat-square" alt="254 Passing Tests" />
  <img src="https://img.shields.io/badge/SAFRS%20CAPSULE-R1-14B8A6?style=flat-square" alt="SAFRS Capsule R1" />
  <img src="https://img.shields.io/badge/G2%20%2F%20G3-GATED-F59E0B?style=flat-square" alt="G2 and G3 Gated" />
  <img src="https://img.shields.io/badge/LICENSE-PROPRIETARY%20PAID-F59E0B?style=flat-square" alt="Proprietary Paid License" />
</td>
</tr>
</table>

## 01 / ORIGIN SIGNAL

Automotive detailing studios operating on an appointment-only model face two linked bottlenecks: prospective customers hesitate when service standards and process rigor are opaque, while workshop staff lose visibility when bookings, multi-stage QC checklists, work orders, and invoices remain scattered across chat threads.

Properworks solves both in one self-contained web and operations capsule for **Properworks Autodetailing Kediri**. It pairs a dark-luxury public Indonesian storefront (Premium Wash, Detailing, Nano Ceramic Coating, and PPF) with a zero-extra-dependency **Properworks OS** backend built directly on Node.js 24 and SQLite WAL.

## 02 / DOCTRINE

<table width="100%">
<tr>
<td width="50%" valign="top">
  <sub><b><code>TRUTHFULNESS BEFORE LAUNCH</code></b></sub><br />
  <sub>Public copy reflects verified workshop workflows only. Street address, official WhatsApp number, official price list, coating brand spelling, warranty terms, and unverified star ratings stay explicitly gated until G2 client sign-off.</sub>
</td>
<td width="50%" valign="top">
  <sub><b><code>EXPLICIT NON-SCOPE (MVP v2.5)</code></b></sub><br />
  <sub>Excluded from MVP: automated WhatsApp sending, online payment gateway processing, driver dispatch or GPS tracking for pickup/delivery, autonomous AI database writes, and unverified POS replacement without client decision.</sub>
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <sub><b><code>HUMAN-CONFIRMED OPERATIONS</code></b></sub><br />
  <sub>Guest reservations always enter as <code>pending</code> and require manual staff confirmation. Invoices assign sequential numbers only at QC-gated finalization, and voids require owner authority with full audit trails.</sub>
</td>
<td width="50%" valign="top">
  <sub><b><code>STANDALONE ZERO-COUPLING CAPSULE</code></b></sub><br />
  <sub>Owns its lockfile, toolchain, tests, HTTP server, SQLite migrations, and pinned container image. Runs identically when extracted outside its enclosing monorepo with zero shared-package imports.</sub>
</td>
</tr>
</table>

## 03 / SYSTEM CONSTELLATION

<table width="100%">
<tr>
<td width="50%" valign="top">
  <sub><b><code>01 · PUBLIC CORPORATE WEB (8 ROUTES)</code></b></sub><br />
  <sub>Implemented. Semantic Indonesian routes (<code>/</code>, <code>/dashboard/</code>, <code>/tentang/</code>, <code>/layanan/</code>, <code>/standar-proses/</code>, <code>/paket/</code>, <code>/reservasi/</code>, <code>/edukasi/</code>), 7 legacy <code>301</code> redirects, 50 unique studio images, Full HD background video, GSAP-synced Lenis smooth scroll, and an interactive Three.js clearcoat hero.</sub><br />
  <img src="https://img.shields.io/badge/IMPLEMENTED-10B981?style=flat-square" alt="Implemented" />
  <img src="https://img.shields.io/badge/SURFACE-22D3EE?style=flat-square" alt="Surface" />
</td>
<td width="50%" valign="top">
  <sub><b><code>02 · OVERVIEW DASHBOARD &amp; STAFF OS</code></b></sub><br />
  <sub>Implemented (local/Node 24 runtime). Protected <code>noindex, nofollow</code> staff dashboard at <code>/dashboard/overview/</code> (KPI and revenue charts, bookings and calendar, WO, customers and follow-up, invoices, AI, knowledge, settings) with 3-role RBAC (<code>owner</code>, <code>staff</code>, <code>technician</code>).</sub><br />
  <img src="https://img.shields.io/badge/IMPLEMENTED-10B981?style=flat-square" alt="Implemented" />
  <img src="https://img.shields.io/badge/CONTROL-14B8A6?style=flat-square" alt="Control" />
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <sub><b><code>03 · BOOKINGS, CRM &amp; WORK ORDERS</code></b></sub><br />
  <sub>Implemented (SQLite migrations <code>v1</code>–<code>v4</code>). Guest &amp; walk-in booking queue, manual WIB calendar, customer/vehicle CRM with <code>promo_opt_out</code>, atomic check-in to Work Order, workflow-seeded QC checklists (Wash 7, Coating 5, PPF 5), approval, and handover.</sub><br />
  <img src="https://img.shields.io/badge/IMPLEMENTED-10B981?style=flat-square" alt="Implemented" />
  <img src="https://img.shields.io/badge/CORE-5B8CFF?style=flat-square" alt="Core" />
</td>
<td width="50%" valign="top">
  <sub><b><code>04 · IMMUTABLE INVOICES, PDF &amp; PAYMENTS</code></b></sub><br />
  <sub>Implemented (SQLite <code>v4</code>). Draft-to-final immutable invoices (<code>INV-PW-YYYYMM-XXXX</code>), dependency-free <code>%PDF-1.4</code> binary and accessible Print HTML renderer, optional <code>external_pos_reference</code>, integer-IDR full/partial payments with overpay/idempotency guards, and owner-only auditable voids.</sub><br />
  <img src="https://img.shields.io/badge/IMPLEMENTED-10B981?style=flat-square" alt="Implemented" />
  <img src="https://img.shields.io/badge/CORE-5B8CFF?style=flat-square" alt="Core" />
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <sub><b><code>05 · KNOWLEDGE BASE &amp; READ-ONLY AI AGENT</code></b></sub><br />
  <sub>Implemented in <code>fallback_manual</code> mode (SQLite <code>v5</code>). Versioned PIC-managed SOP/FAQ store plus internal AI assistant with 6 allowlisted read-only RBAC tools, draft-only handoffs, prompt-injection filtering, PII redaction, and token budget cap. Live LLM provider activation awaits G3 authorization.</sub><br />
  <img src="https://img.shields.io/badge/FALLBACK%20READY-8B5CF6?style=flat-square" alt="Fallback Ready" />
  <img src="https://img.shields.io/badge/LLM%20KEY%20GATED-F59E0B?style=flat-square" alt="LLM Key Gated" />
</td>
<td width="50%" valign="top">
  <sub><b><code>06 · CLIENT DATA (G2) &amp; PRODUCTION HOST (G3)</code></b></sub><br />
  <sub>Pending external client &amp; owner sign-off. 16 client business data items remain unverified before public publication, and live Node 24/Docker staging host provisioning, domain cutover, and <code>PW_AI_API_KEY</code> configuration require explicit R3 authorization.</sub><br />
  <img src="https://img.shields.io/badge/PENDING%20G2%20%2F%20G3-F59E0B?style=flat-square" alt="Pending G2 and G3" />
</td>
</tr>
</table>

## 04 / THE ENGINE ROOM

Properworks compiles source-first **Astro 5**, **TypeScript**, **Tailwind CSS v4**, and **React 19** islands into `130` deterministic files under `dist/` (verified with SHA-256 digests in `dist/build-manifest.json`). At runtime, `server.js` and `src/server-app.mjs` serve both the static public storefront and the authenticated `/api/os/*` backend using Node.js 24 built-ins (`node:sqlite`, `node:crypto`, `node:http`, `node:fs`, native `fetch`) with zero external database or PDF dependencies.

Stateless public preview deployments (`vercel.json` + `api/*.js`) serve the 8 public Indonesian routes, static JSON fixtures, and validated public forms without SQLite persistence; persistent Properworks OS operation requires the Node.js 24 + SQLite server runtime (`server.js` or the pinned `Dockerfile`).

<details open>
<summary><b><code>RUNTIME TOPOLOGY // PUBLIC WEB &amp; PROPERWORKS OS</code></b></summary>

```mermaid
%%{init: {"flowchart": {"htmlLabels": false, "padding": 20}, "themeVariables": {"fontFamily": "monospace", "fontSize": "12px"}}}%%
flowchart TB
  VISITOR["VEHICLE OWNER / VISITOR"]
  STAFF["OWNER / STAFF / TECHNICIAN"]
  PUBLIC["PUBLIC WEB (8 ROUTES + THREE.JS + LENIS)"]
  INTERNAL["INTERNAL UI (/DASHBOARD/OVERVIEW + /OS)"]
  HTTP["NODE 24 HTTP SERVER (SERVER.JS / SERVER-APP.MJS)"]
  GATE["AUTH / SCRYPT / CSRF / RBAC / RATE-LIMIT GATE"]
  OS["PROPERWORKS OS SERVICES (SRC/OS/*.MJS)"]
  AI["READ-ONLY AI AGENT (6 ALLOWLISTED TOOLS)"]
  GUARD["INJECTION / PII / BUDGET / OPT-OUT GUARD"]
  DB["SQLITE WAL (MIGRATIONS V1-V5) + BACKUPS"]
  FALLBACK["FALLBACK MANUAL / G2 REFUSAL / 401-429"]

  VISITOR --> PUBLIC
  STAFF --> INTERNAL
  PUBLIC --> HTTP
  INTERNAL --> HTTP
  HTTP --> GATE
  GATE -->|authorized| OS
  GATE -->|authorized| AI
  GATE -. denied / rate-limited .-> FALLBACK
  OS --> DB
  AI --> GUARD
  GUARD -->|redacted read-only| DB
  GUARD -. blocked / no key / gap .-> FALLBACK
  AI -. draft-only handoff .-> STAFF
  FALLBACK -. human action .-> STAFF

  classDef authority fill:#0D1117,stroke:#F59E0B,color:#ffffff,stroke-width:2px;
  classDef agent fill:#0D1117,stroke:#8B5CF6,color:#ffffff,stroke-width:2px;
  classDef control fill:#0D1117,stroke:#14B8A6,color:#ffffff,stroke-width:2px;
  classDef core fill:#0D1117,stroke:#5B8CFF,color:#ffffff,stroke-width:2px;
  classDef shared fill:#0D1117,stroke:#64748B,color:#ffffff,stroke-width:1.5px;
  classDef surface fill:#0D1117,stroke:#22D3EE,color:#ffffff,stroke-width:1.5px;
  classDef danger fill:#0D1117,stroke:#EF4444,color:#ffffff,stroke-width:2px;
  class VISITOR,STAFF authority;
  class PUBLIC,INTERNAL surface;
  class HTTP,OS core;
  class GATE,GUARD control;
  class AI agent;
  class DB shared;
  class FALLBACK danger;
```

</details>

## 05 / SIGNAL PATH

Every reservation enters as an unconfirmed `pending` request (or staff-recorded walk-in), transitions through manual staff confirmation, converts atomically into a single Work Order with service-specific QC stages, finalizes into an immutable numbered invoice (`INV-PW-YYYYMM-XXXX`), and records manual IDR payments without ever auto-confirming bookings or auto-sending customer messages.

<details open>
<summary><b><code>SIGNAL PATH // BOOKING → WORK ORDER → INVOICE → PAYMENT</code></b></summary>

```mermaid
%%{init: {"flowchart": {"htmlLabels": false, "padding": 20}, "themeVariables": {"fontFamily": "monospace", "fontSize": "12px"}}}%%
flowchart TB
  REQ["GUEST / WALK-IN BOOKING REQUEST"]
  VAL["SCHEMA / HONEYPOT / RATE-LIMIT CHECK"]
  PEND["PENDING BOOKING QUEUE (PW-REQ)"]
  CONF["MANUAL STAFF CONFIRMATION (WIB CALENDAR)"]
  WO["ATOMIC WORK ORDER + QC CHECKLIST"]
  QCGATE["QC PASSED + APPROVAL GATE"]
  INV["IMMUTABLE FINAL INVOICE + PDF 1.4 / PRINT"]
  PAY["MANUAL IDR PAYMENT LEDGER"]
  REJ["REJECT / BLOCK / OWNER-ONLY VOID AUDIT"]

  REQ --> VAL
  VAL -->|valid| PEND
  VAL -. 400 / 413 / 429 .-> REJ
  PEND --> CONF
  CONF --> WO
  WO --> QCGATE
  QCGATE -->|passed| INV
  QCGATE -. incomplete QC / rework .-> REJ
  INV --> PAY
  PAY -. overpay / void request .-> REJ

  classDef authority fill:#0D1117,stroke:#F59E0B,color:#ffffff,stroke-width:2px;
  classDef control fill:#0D1117,stroke:#14B8A6,color:#ffffff,stroke-width:2px;
  classDef core fill:#0D1117,stroke:#5B8CFF,color:#ffffff,stroke-width:2px;
  classDef shared fill:#0D1117,stroke:#64748B,color:#ffffff,stroke-width:1.5px;
  classDef surface fill:#0D1117,stroke:#22D3EE,color:#ffffff,stroke-width:1.5px;
  classDef danger fill:#0D1117,stroke:#EF4444,color:#ffffff,stroke-width:2px;
  class CONF authority;
  class VAL,QCGATE control;
  class REQ,WO,INV core;
  class PEND,PAY shared;
  class REJ danger;
```

</details>

All mutating staff operations enforce `X-Requested-With: ProperworksOS` CSRF validation and server-side RBAC. Technicians receive `403` on financial, user, and backup endpoints and redacted PII on operational summaries; invoice voids require `owner` authority and are blocked while valid payments exist.

## 06 / BUILD PROTOCOL

### Requirements

- **Runtime:** Node.js `>=24 <25` (verified on `Node 24.18.0`, built-in `node:sqlite`) and `pnpm@12.30.1` (`pnpm-lock.yaml` owned locally).
- **Optional environment variables (names only; never commit values):**
  - Server & SQLite: `HOST` (default `127.0.0.1`), `PORT` (default `4174`), `NODE_ENV`, `PW_DB_PATH`, `PW_DATA_DIR`, `PW_DEMO_PASSWORD`, `PW_SKIP_SEED`, `PW_OWNER_EMAIL`, `PW_OWNER_NAME`, `PW_OWNER_PASSWORD`, `TRUST_PROXY`, `VERCEL`.
  - Optional AI provider (disabled by default → `fallback_manual`): `PW_AI_PROVIDER` (`openai` | `anthropic` | `gemini` | `disabled`), `PW_AI_API_KEY`, `PW_AI_MODEL`, `PW_AI_BASE_URL`, `PW_AI_MONTHLY_TOKEN_BUDGET`.

### Local development

Run from the repository (or capsule) root:

```bash
node scripts/install.mjs
node scripts/build.mjs
node server.js
```

Open `http://127.0.0.1:4174/` for the public storefront, `http://127.0.0.1:4174/dashboard/` for the public interactive studio hub, or `http://127.0.0.1:4174/dashboard/overview/` for the staff dashboard. The old `/os/` address redirects there.

### Verification

All six capsule lifecycle commands are directly executable and verified locally (`254/254` tests passing across 9 suites, `124` files `biome check` 0 errors, `104` files `astro check` 0 errors, `130` deterministic files in `dist/`):

```bash
node scripts/pnpm.mjs run lint
node scripts/pnpm.mjs run typecheck
node scripts/build.mjs
node scripts/pnpm.mjs run test
node scripts/deploy-dry-run.mjs
```

### Deployment and rollback

- **Persistent OS runtime (recommended for full Properworks OS):** Build the pinned non-root container in [Dockerfile](Dockerfile) (`node:24-alpine3.22` pinned by SHA-256, `USER node`, port `4174`, `PW_DATA_DIR=/data`, `VOLUME ["/data"]`) and attach a named volume:

  ```bash
  docker build -t properworks .
  docker run -d --name properworks -p 4174:4174 -v properworks-data:/data -e PW_SKIP_SEED=1 properworks
  ```

  Running with `PW_SKIP_SEED=1` creates no accounts. Create the first owner once with `docker exec -it properworks node src/os/create-owner.mjs`; the command asks for the email, name and password (or reads `PW_OWNER_EMAIL`, `PW_OWNER_NAME`, `PW_OWNER_PASSWORD`), refuses to run when any account exists, and adds the four base services with price 0 for the owner to fill in under *Pengaturan*. An owner who forgot the password sets a new one with `docker exec -it properworks node src/os/create-owner.mjs --reset` (same email and password inputs, no name); it works only for an active owner account and signs that account out everywhere. Without an interactive terminal the command needs those environment variables. For everyone else, an owner sets a new password under *Pengaturan → Akun Staf*. Without a named volume (`-v properworks-data:/data`), Docker creates an unnamed volume that a replacement container does not reuse. Before schema upgrades or releases, create an owner backup via `POST /api/os/backups` so rollback restores both the prior image and the verified SQLite snapshot.
- **Stateless public web preview (Vercel):** Configured in [vercel.json](vercel.json) (`node scripts/build.mjs` → `dist/` + `api/*.js`). Public forms validate without SQLite persistence; roll back by re-promoting the previous immutable deployment.

## 07 / OPERATING STANDARD

> [!IMPORTANT]
> Human authority governs all consequential operations. Production deploys, DNS/domain cuts, real customer PII activation, G2 commercial data publication, and live `PW_AI_API_KEY` provisioning are classified `R3` and require explicit authorization from **Gaffer (dr. Ferdi Iskandar)**.

<table width="100%">
<tr>
<td width="50%" valign="top">
  <sub><b><code>DATA &amp; SECURITY</code></b></sub><br />
  <sub>Passwords use salted <code>crypto.scryptSync</code> + <code>timingSafeEqual</code>; sessions use <code>HttpOnly</code>, <code>SameSite=Lax</code> cookies; mutating OS routes enforce <code>X-Requested-With: ProperworksOS</code> CSRF checks and 3-role RBAC. Public forms cap bodies at 64 KB (<code>413</code>), enforce bounded rate limiting (<code>429</code>), and reject honeypots. Security headers (<code>nosniff</code>, <code>DENY</code>, <code>no-store</code>, <code>noindex, nofollow</code> on internal routes) apply across Node and Vercel.</sub>
</td>
<td width="50%" valign="top">
  <sub><b><code>FAILURE &amp; RECOVERY</code></b></sub><br />
  <sub>Missing <code>PW_AI_API_KEY</code>, LLM timeouts (15s), provider outages, or exhausted monthly token budgets degrade deterministically to <code>fallback_manual</code> without blocking core OS workflows. WebGL falls back cleanly to studio photography under reduced motion or unsupported GPUs. Production mode blocks default demo seeding unless <code>PW_SKIP_SEED=1</code> or <code>PW_DEMO_PASSWORD</code> (&gt;= 10 chars) is explicitly set. Hot SQLite snapshots support backward-compatible <code>v1</code>–<code>v7</code> restore.</sub>
</td>
</tr>
</table>

Security posture and escalation boundaries are documented in [SECURITY.md](SECURITY.md); capsule agent boundaries live in [AGENTS.md](AGENTS.md).

## 08 / FOUNDATION

Within the Sentra monorepo, Properworks is governed as SAFRS standalone project capsule `corporate/properworks` (`risk: R1`, [project.contract.json](project.contract.json)) under the **Human-Governed · Agent-Executed · Machine-Enforced** operating model. All seven contract lifecycle stages (`install`, `lint`, `typecheck`, `test`, `build`, `run`, `deployDryRun`) execute exclusively from capsule-local code and lockfiles with zero imports from root workspace packages, and standalone extraction is verified via `pnpm project:verify corporate/properworks` prior to public repository export.

## 09 / INSTRUMENTATION

<table width="100%">
<tr>
<td width="50%" valign="top">
  <sub><b><code>CORE STACK</code></b></sub><br />
  <sub><b>Frontend:</b> Astro <code>^5.7.4</code>, TypeScript <code>^5.8.3</code>, Tailwind CSS <code>^4.1.3</code> (<code>@tailwindcss/vite</code>), React <code>^19.1.0</code>, Swup <code>^4.8.2</code>, GSAP <code>^3.13.0</code>, Lenis <code>^1.3.1</code>, Three.js <code>^0.188.0</code>.<br /><b>Backend:</b> Node.js <code>&gt;=24 &lt;25</code>, built-in <code>node:sqlite</code> (WAL), <code>node:http</code>, <code>node:crypto</code>, native <code>fetch</code>, zero extra backend npm packages.</sub>
</td>
<td width="50%" valign="top">
  <sub><b><code>VERIFICATION &amp; INFRASTRUCTURE</code></b></sub><br />
  <sub><b>Quality:</b> Biome <code>^1.9.4</code> (lint &amp; format), <code>@astrojs/check ^0.9.4</code> (typecheck), Node.js native test runner (<code>node --test --test-concurrency=1</code>, 9 suites, 229 tests).<br /><b>Packaging:</b> Deterministic SHA-256 manifest (<code>scripts/build.mjs</code>), tamper-detecting <code>scripts/deploy-dry-run.mjs</code>, pinned <code>node:24-alpine3.22</code> non-root <code>Dockerfile</code>, and stateless <code>vercel.json</code> preview config.</sub>
</td>
</tr>
</table>

## 10 / OPEN CHANNEL

- **Public Preview (Stateless Public Web Only):** [https://properworks.vercel.app](https://properworks.vercel.app) *(persistent OS requires Node.js 24 + SQLite host)*
- **Documentation:** [AGENTS.md](AGENTS.md) · [docs/architecture.md](docs/architecture.md) · [docs/data.md](docs/data.md) · [docs/testing.md](docs/testing.md)
- **Security Policy:** [SECURITY.md](SECURITY.md)
- **Workshop Social Profiles:** [Instagram (@properworks.id)](https://www.instagram.com/properworks.id) · [Facebook (Properworks)](https://www.facebook.com/properworks)
- **License:** **Proprietary / Commercial (Paid License) — All Rights Reserved.** No open-source license is granted in this repository. Commercial deployment, reproduction, modification, or redistribution requires an active paid commercial license agreement with **Sentra Artificial Intelligence**.

<p align="center">
  <sub><b>Sentra Artificial Intelligence</b></sub><br />
  <sub><code>HUMAN-GOVERNED · AGENT-EXECUTED · MACHINE-ENFORCED</code></sub>
</p>
