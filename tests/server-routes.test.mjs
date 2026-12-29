import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import membershipHandler from "../api/membership-signup-form.js";
import spaceRentalHandler from "../api/space-rental-form.js";
import { buildFinanceTrend } from "../src/components/overview/analytics.ts";
import {
  loadPaymentsRange,
  trend,
} from "../src/components/overview/bookings.ts";
import { renderInvoicePrintHtml } from "../src/os/pdf.mjs";
import { toWibDateString } from "../src/os/time.mjs";
import { createRequestHandler, resetRateLimiter } from "../src/server-app.mjs";

const capsule = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const distDir = path.join(capsule, "dist");

let server;
let baseUrl;
let tempDir;
let handler;

function futureWibDate(daysAhead = 3) {
  return toWibDateString(
    new Date(Date.now() + daysAhead * 86_400_000).toISOString(),
  );
}

before(async () => {
  const built = spawnSync(process.execPath, ["scripts/build.mjs"], {
    cwd: capsule,
    stdio: "inherit",
  });
  assert.equal(built.status, 0, "Build must succeed before route tests");
  resetRateLimiter();
  tempDir = mkdtempSync(path.join(os.tmpdir(), "pw-routes-test-"));
  handler = createRequestHandler(distDir, {
    dbPath: path.join(tempDir, "properworks.sqlite"),
  });
  server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end("Internal Server Error");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  handler?.close?.();
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

const routes = [
  "/",
  "/dashboard/",
  "/tentang/",
  "/tentang",
  "/layanan/",
  "/standar-proses/",
  "/paket/",
  "/reservasi/",
  "/edukasi/",
];

for (const route of routes) {
  test(`serves canonical Indonesian HTML route ${route}`, async () => {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") || "", /^text\/html/u);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(
      res.headers.get("referrer-policy"),
      "strict-origin-when-cross-origin",
    );
    assert.ok(res.headers.get("permissions-policy"));
    const html = await res.text();
    assert.match(html, /<meta\s+name="text-scale"\s+content="scale"/u);
    assert.match(html, /id="swup"[^>]*tabindex="-1"/u);
    assert.match(html, /PROTOTYPE/u);
    assert.match(html, /By Sentra Artificial Intelligence/u);
    assert.match(html, /application\/ld\+json/u);
    assert.doesNotMatch(html, /retriever-mode/u);
    assert.doesNotMatch(html, /\?dpl=/u);
    assert.doesNotMatch(html, /data-scroll-wrapper=""[^>]*\bscroll-smooth\b/u);
    assert.doesNotMatch(
      html,
      /-z-10[^>]*data-background-video-wrapper/u,
      "Background video wrapper must not use negative z-index behind opaque body background",
    );
    const videoTag = html.match(/<video[^>]*data-background-video[^>]*>/u)?.[0];
    assert.ok(videoTag);
    assert.match(
      videoTag,
      route === "/" ? /preload="auto"/u : /preload="none"/u,
      "Only the home page plays the background video, so only it may preload it",
    );
    assert.equal(
      /\ssrc="\/videos\/background-video-v2\.mp4"/u.test(html),
      route === "/",
      "WebKit downloads the video despite preload=none, so inner pages must not name it as a source",
    );
    const usesBold = route === "/reservasi/" || route === "/dashboard/";
    assert.deepEqual(
      [...html.matchAll(/<link rel="preload"[^>]*>/gu)].map(([tag]) => tag),
      ["Regular", "SemiBold", ...(usesBold ? ["Bold"] : [])].map(
        (weight) =>
          `<link rel="preload" href="/fonts/NeuePlak-${weight}.woff2" as="font" type="font/woff2" crossorigin>`,
      ),
      "A font found late swaps in after the first paint and moves the text",
    );
  });
}

const legacyRedirects = [
  ["/about/", "/tentang/"],
  ["/about", "/tentang/"],
  ["/vehicle-amenities/", "/layanan/"],
  ["/social-amenities/", "/standar-proses/"],
  ["/membership/", "/paket/"],
  ["/rent-the-space/", "/reservasi/"],
  ["/upcoming-events/", "/edukasi/"],
];

test("the removed /os/ screen sends old bookmarks to the staff dashboard", async () => {
  for (const oldPath of ["/os", "/os/", "/os/?section=bookings&booking=x"]) {
    const res = await fetch(`${baseUrl}${oldPath}`, { redirect: "manual" });
    assert.equal(res.status, 301, oldPath);
    assert.equal(res.headers.get("location"), "/dashboard/overview/");
  }
  const vercel = JSON.parse(
    readFileSync(path.join(capsule, "vercel.json"), "utf8"),
  );
  for (const source of ["/os", "/os/"]) {
    const rule = vercel.redirects.find((entry) => entry.source === source);
    assert.equal(rule?.destination, "/dashboard/overview/", source);
    assert.equal(rule?.permanent, true, source);
  }
});

for (const [oldPath, expectedLocation] of legacyRedirects) {
  test(`redirects legacy route ${oldPath} with 301 to ${expectedLocation}`, async () => {
    const res = await fetch(`${baseUrl}${oldPath}`, { redirect: "manual" });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get("location"), expectedLocation);
    await res.text();
  });
}

test("serves valid sitemap.xml and robots.txt for SEO", async () => {
  const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(sitemapRes.status, 200);
  assert.match(sitemapRes.headers.get("content-type") || "", /xml/u);
  const xml = await sitemapRes.text();
  assert.match(xml, /https:\/\/properworks\.id\/layanan\//u);
  assert.match(xml, /https:\/\/properworks\.id\/reservasi\//u);

  const robotsRes = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robotsRes.status, 200);
  const robots = await robotsRes.text();
  assert.match(robots, /Sitemap:\s*https:\/\/properworks\.id\/sitemap\.xml/u);
});

test("dashboard enforces SPDS truthfulness (no unverified 5-star rating) and unified Lenis wrapper", async () => {
  const res = await fetch(`${baseUrl}/dashboard/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.doesNotMatch(html, /data-lenis-prevent/u);
  assert.match(html, /pw-dash-scroll[^>]*data-scroll-wrapper=""/u);
  assert.match(html, /data-scroll-content=""/u);
  assert.doesNotMatch(html, /pw-stars/u);
  assert.match(html, /Ulasan Asli Google Maps/u);
  assert.match(html, /data-automotive-canvas=""/u);
  assert.match(html, /data-service-demo="wash"/u);
  assert.match(html, /data-service-demo="detailing"/u);
  assert.match(html, /data-service-demo="coating"/u);
  assert.match(html, /data-service-demo="ppf"/u);
  for (const num of [
    "01",
    "02",
    "03",
    "04",
    "05",
    "06",
    "07",
    "08",
    "09",
    "10",
  ]) {
    assert.match(html, new RegExp(num, "u"), `Missing destination ${num}`);
  }
});

test("serves GET /api/weather/, /api/events/, and /api/car-of-the-month/ as JSON", async () => {
  const weatherRes = await fetch(`${baseUrl}/api/weather/`);
  assert.equal(weatherRes.status, 200);
  assert.match(
    weatherRes.headers.get("content-type") || "",
    /application\/json/u,
  );
  const weather = await weatherRes.json();
  assert.equal(weather.location, "Kediri");
  assert.equal(typeof weather.temperature, "number");

  const eventsRes = await fetch(`${baseUrl}/api/events/`);
  assert.equal(eventsRes.status, 200);
  const events = await eventsRes.json();
  assert.ok(Array.isArray(events.events));

  const cotmRes = await fetch(`${baseUrl}/api/car-of-the-month/`);
  assert.equal(cotmRes.status, 200);
  const cotm = await cotmRes.json();
  assert.equal(typeof cotm.car?.name, "string");
  assert.equal(cotm.car?.imageSrc, "/images/02-jimny-1536.webp");
});

test("serves MP4 Range 206 requests and static studio media", async () => {
  const videoRes = await fetch(`${baseUrl}/videos/background-video-v2.mp4`, {
    headers: { Range: "bytes=0-1023" },
  });
  assert.equal(videoRes.status, 206);
  assert.equal(videoRes.headers.get("content-type"), "video/mp4");
  assert.match(videoRes.headers.get("content-range") || "", /^bytes 0-1023\//u);
  const buf = await videoRes.arrayBuffer();
  assert.equal(buf.byteLength, 1024);

  const imgWebpRes = await fetch(`${baseUrl}/images/01-pearl-1536.webp`);
  assert.equal(imgWebpRes.status, 200);
  assert.equal(imgWebpRes.headers.get("content-type"), "image/webp");
  await imgWebpRes.arrayBuffer();

  for (const name of [
    "pw-bmw-polisher",
    "pw-hand-coating",
    "pw-masked-fender",
    "pw-tech-polishing",
  ]) {
    const photoRes = await fetch(`${baseUrl}/images/${name}.webp`);
    assert.equal(photoRes.status, 200, name);
    assert.equal(photoRes.headers.get("content-type"), "image/webp");
    await photoRes.arrayBuffer();
  }
});

test("POST /api/membership-signup-form/ validates fields, honeypot, and returns expected schema", async () => {
  resetRateLimiter();
  const validForm = new FormData();
  validForm.set("name", "Test Member");
  validForm.set("email", "member@example.com");
  validForm.set("phone", "555-0100");
  validForm.set("contact_preference", "whatsapp");
  validForm.set("membership_tier", "Detailing");
  validForm.set("secret_field", "");

  const okRes = await fetch(`${baseUrl}/api/membership-signup-form/`, {
    method: "POST",
    body: validForm,
  });
  assert.equal(okRes.status, 503);
  assert.match(
    (await okRes.json()).message,
    /belum tersimpan.*@properworks\.id/u,
  );

  const botForm = new FormData();
  botForm.set("name", "Spam Bot");
  botForm.set("email", "bot@example.com");
  botForm.set("phone", "555-0101");
  botForm.set("contact_preference", "email");
  botForm.set("secret_field", "caught");

  const botRes = await fetch(`${baseUrl}/api/membership-signup-form/`, {
    method: "POST",
    body: botForm,
  });
  assert.equal(botRes.status, 400);
  await botRes.json();
});

test("POST /api/space-rental-form/ validates required fields and enforces rate limit", async () => {
  resetRateLimiter();
  const form = new FormData();
  form.set("name", "Event Host");
  form.set("email", "host@example.com");
  form.set("phone", "0812-0000-0199");
  form.set("contact_preference", "whatsapp");
  form.set("rental_space", "Nano Ceramic Coating");
  form.set("event_date", futureWibDate(3));
  form.set("guest_count", "1");
  form.set("event_desc", "Inspeksi dan coating");
  form.set("secret_field", "");

  const okRes = await fetch(`${baseUrl}/api/space-rental-form/`, {
    method: "POST",
    body: form,
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.match(okJson?.message?.messageBody || "", /pending/i);

  const missingForm = new FormData();
  missingForm.set("name", "Incomplete");
  const badRes = await fetch(`${baseUrl}/api/space-rental-form/`, {
    method: "POST",
    body: missingForm,
  });
  assert.equal(badRes.status, 400);
  const badJson = await badRes.json();
  assert.match(badJson.message || "", /Mohon lengkapi kolom wajib/u);
  assert.doesNotMatch(badJson.message || "", /rental_space/u);

  const badEmailRes = await fetch(`${baseUrl}/api/membership-signup-form/`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Test",
      email: "invalid-email",
      phone: "0812000000",
      contact_preference: "whatsapp",
    }),
  });
  assert.equal(badEmailRes.status, 400);
  const badEmailJson = await badEmailRes.json();
  assert.match(badEmailJson.message || "", /email yang valid/i);

  const hugeRes = await fetch(`${baseUrl}/api/membership-signup-form/`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Huge",
      email: "huge@example.com",
      phone: "0812000000",
      contact_preference: "whatsapp",
      padding: "x".repeat(70 * 1024),
    }),
  });
  assert.equal(hugeRes.status, 413);
  await hugeRes.json();

  // Verify bounded rate limiter triggers 429 and cannot be bypassed via spoofed X-Forwarded-For
  resetRateLimiter();
  let lastStatus = 200;
  for (let i = 0; i < 21; i += 1) {
    const burstRes = await fetch(`${baseUrl}/api/membership-signup-form/`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": `198.51.100.${i + 1}`,
      },
      body: JSON.stringify({
        name: "Burst",
        email: "burst@example.com",
        phone: "0812000000",
        contact_preference: "whatsapp",
      }),
    });
    lastStatus = burstRes.status;
    await burstRes.text();
  }
  assert.equal(lastStatus, 429);
  resetRateLimiter();
});

test("enforces HEAD, 405 on unsupported methods, and 416 on invalid Range", async () => {
  const headRes = await fetch(`${baseUrl}/`, { method: "HEAD" });
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), "");

  const putRes = await fetch(`${baseUrl}/`, { method: "PUT" });
  assert.equal(putRes.status, 405);
  await putRes.text();

  const badRangeRes = await fetch(`${baseUrl}/videos/background-video-v2.mp4`, {
    headers: { Range: "bytes=999999999-9999999999" },
  });
  assert.equal(badRangeRes.status, 416);
  await badRangeRes.text();
});

test("blocks non-public paths and path traversal attempts", async () => {
  const secretRes = await fetch(`${baseUrl}/package.json`);
  assert.equal(secretRes.status, 404);
  await secretRes.text();

  const travRes = await fetch(`${baseUrl}/_astro/%2e%2e/server.js`);
  assert.ok(travRes.status === 403 || travRes.status === 404);
  await travRes.text();
});

async function invokeVercelHandler(handler, req) {
  let statusCode = 0;
  let headers = {};
  let rawBody = "";
  const res = {
    writeHead(code, hdrs = {}) {
      statusCode = code;
      headers = hdrs;
    },
    end(chunk = "") {
      rawBody += Buffer.isBuffer(chunk)
        ? chunk.toString("utf8")
        : String(chunk);
    },
  };
  await handler(req, res);
  return { statusCode, headers, json: JSON.parse(rawBody) };
}

test("Vercel serverless form handlers enforce POST and validate payloads", async () => {
  resetRateLimiter();
  const getMembership = await invokeVercelHandler(membershipHandler, {
    method: "GET",
    headers: {},
  });
  assert.equal(getMembership.statusCode, 405);
  assert.equal(getMembership.headers.Allow, "POST");
  assert.equal(getMembership.headers["Cache-Control"], "no-store");
  assert.equal(getMembership.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(getMembership.headers["X-Frame-Options"], "DENY");
  assert.equal(
    getMembership.headers["Referrer-Policy"],
    "strict-origin-when-cross-origin",
  );
  assert.ok(getMembership.headers["Permissions-Policy"]);

  const okMembership = await invokeVercelHandler(membershipHandler, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.10",
    },
    body: {
      name: "Budi Santoso",
      email: "budi@example.com",
      phone: "081200000000",
      contact_preference: "whatsapp",
      secret_field: "",
    },
  });
  assert.equal(okMembership.statusCode, 503);
  assert.match(okMembership.json.message, /belum tersimpan.*@properworks\.id/u);

  const getRental = await invokeVercelHandler(spaceRentalHandler, {
    method: "GET",
    headers: {},
  });
  assert.equal(getRental.statusCode, 405);
  assert.equal(getRental.headers.Allow, "POST");
  assert.equal(getRental.headers["Cache-Control"], "no-store");
  assert.equal(getRental.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(getRental.headers["X-Frame-Options"], "DENY");
  assert.equal(
    getRental.headers["Referrer-Policy"],
    "strict-origin-when-cross-origin",
  );
  assert.ok(getRental.headers["Permissions-Policy"]);

  const okRental = await invokeVercelHandler(spaceRentalHandler, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.11",
    },
    body: {
      name: "Budi Santoso",
      email: "budi@example.com",
      phone: "081200000000",
      contact_preference: "whatsapp",
      rental_space: "Nano Ceramic Coating",
      event_date: futureWibDate(3),
      guest_count: "1",
      event_desc: "Inspeksi cat dan coating",
      secret_field: "",
    },
  });
  assert.equal(okRental.statusCode, 503);
  assert.match(okRental.json.message, /belum tersimpan.*@properworks\.id/u);
});

test("the staff dashboard route enforces noindex, text-scale, and security headers", async () => {
  for (const route of ["/dashboard/overview/"]) {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200, `Expected 200 on ${route}`);
    assert.match(res.headers.get("content-type") || "", /^text\/html/u);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
    const html = await res.text();
    assert.match(
      html,
      /<meta\s+name="text-scale"\s+content="scale"/u,
      `Missing text-scale meta on ${route}`,
    );
    assert.match(
      html,
      /<meta\s+name="robots"\s+content="noindex,\s*nofollow"/u,
      `Missing noindex meta on ${route}`,
    );
  }
});

test("typography stylesheets, components, and invoice print HTML enforce Modern Web Guidance standards", () => {
  function collectFiles(dir, extensions) {
    const results = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...collectFiles(fullPath, extensions));
      } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
        results.push(fullPath);
      }
    }
    return results;
  }

  const styleFiles = collectFiles(path.join(capsule, "src", "styles"), [
    ".css",
  ]);
  for (const file of styleFiles) {
    const rel = path.relative(capsule, file);
    const css = readFileSync(file, "utf8");
    assert.doesNotMatch(
      css,
      /(?:^|\n)\s*(?:html|:root)\s*\{[^}]*font(?:-size)?\s*:/su,
      `${rel} must not override root font-size on html or :root`,
    );
    assert.doesNotMatch(
      css,
      /font-size\s*:\s*\d+(?:\.\d+)?px/u,
      `${rel} must not use hardcoded px font-size`,
    );
    assert.doesNotMatch(
      css,
      /font\s*:\s*[^;]*\b\d+(?:\.\d+)?px/u,
      `${rel} must not use px in font shorthand`,
    );
    assert.doesNotMatch(
      css,
      /font-size\s*:\s*0\.[0-6]\d*rem\b/u,
      `${rel} must not declare sub-12px (< 0.75rem) font-size`,
    );
    assert.doesNotMatch(
      css,
      /font-size\s*:\s*clamp\(\s*[^,]+,\s*\d+(?:\.\d+)?vw\s*,/u,
      `${rel} clamp() font-size must combine rem/em + vw (not pure vw)`,
    );
  }

  const uiFiles = collectFiles(path.join(capsule, "src"), [".astro", ".tsx"]);
  for (const file of uiFiles) {
    const rel = path.relative(capsule, file);
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(
      source,
      /text-\[0\.[0-6]\d*rem\]/u,
      `${rel} must not use sub-12px (< 0.75rem) Tailwind text classes`,
    );
    assert.doesNotMatch(
      source,
      /text-\[clamp\([^,]+,\s*\d+(?:\.\d+)?vw\s*,/u,
      `${rel} clamp() typography must combine rem/em + vw`,
    );
  }

  const printHtml = renderInvoicePrintHtml({
    invoice: {
      id: "inv-check",
      invoice_number: "INV-PW-202612-0099",
      status: "final",
      subtotal_idr: 500_000,
      discount_idr: 0,
      tax_idr: 0,
      total_idr: 500_000,
      paid_idr: 500_000,
      balance_idr: 0,
      issued_at: "2026-12-27T05:00:00.000Z",
    },
    lines: [
      {
        description: "Premium Wash",
        quantity: 1,
        unit_price_idr: 500_000,
        line_total_idr: 500_000,
      },
    ],
    workOrder: {
      wo_number: "WO-PW-202612-0099",
      service_summary: "Premium Wash",
    },
    customer: { full_name: "Demo Client", phone_display: "0812-0000-0000" },
    vehicle: {
      plate_number: "AG 9999 PW",
      make_model: "Demo Car",
      color: "Hitam",
    },
    payments: [],
  });
  assert.match(printHtml, /<meta\s+name="text-scale"\s+content="scale"/u);
  assert.doesNotMatch(printHtml, /font-size\s*:\s*\d+(?:\.\d+)?px/u);
  assert.doesNotMatch(printHtml, /font\s*:\s*[^;]*\b\d+(?:\.\d+)?px/u);

  const bins = buildFinanceTrend(
    [
      {
        status: "final",
        issued_at: "2026-12-27T05:00:00.000Z",
        total_idr: 1_500_000,
      },
      {
        status: "void",
        issued_at: "2026-12-27T05:00:00.000Z",
        total_idr: 9_999_999,
      },
    ],
    [
      {
        status: "valid",
        paid_at: "2026-12-27T06:00:00.000Z",
        amount_idr: 600_000,
      },
      {
        status: "voided",
        paid_at: "2026-12-27T06:00:00.000Z",
        amount_idr: 999_000,
      },
    ],
    "2026-12-21",
    "week",
  );
  assert.equal(bins.length, 7);
  assert.equal(
    bins.reduce((sum, b) => sum + b.billedIdr, 0),
    1_500_000,
  );
  assert.equal(
    bins.reduce((sum, b) => sum + b.paidIdr, 0),
    600_000,
  );
});

test("dashboard scroll pipeline avoids live full-screen video blur, WebGL backdrop-filter stacking, and duplicate Lenis listeners", () => {
  const mainTs = readFileSync(
    path.join(capsule, "src/scripts/main.ts"),
    "utf8",
  );
  const scrollEngineTs = readFileSync(
    path.join(capsule, "src/scripts/scroll-engine.ts"),
    "utf8",
  );
  const dashboardCss = readFileSync(
    path.join(capsule, "src/styles/dashboard.css"),
    "utf8",
  );
  const automotiveSceneTs = readFileSync(
    path.join(capsule, "src/scripts/webgl/automotive-scene.ts"),
    "utf8",
  );

  assert.doesNotMatch(
    mainTs,
    /filter:\s*"blur\(/u,
    "main.ts must not apply live CSS blur filter to full-viewport paused <video> during scroll",
  );
  assert.doesNotMatch(
    dashboardCss,
    /backdrop-filter\s*:/u,
    "dashboard.css must not stack backdrop-filter blur over live WebGL canvas and scrolling cards",
  );
  assert.match(
    scrollEngineTs,
    /smoothWheel:\s*true/u,
    "scroll-engine.ts should enable Lenis smoothWheel glide",
  );
  assert.match(
    scrollEngineTs,
    /gsap\.ticker\.lagSmoothing\(0\)/u,
    "scroll-engine.ts should synchronize Lenis with gsap.ticker without lag-smoothing jumps",
  );
  assert.match(
    scrollEngineTs,
    /destroyActiveLenis/u,
    "scroll-engine.ts must enforce a single active Lenis instance without competing wheel listeners",
  );
  assert.match(
    scrollEngineTs,
    /onScrollActivity/u,
    "scroll-engine.ts should publish scroll activity state so heavy effects pause during scroll",
  );
  assert.match(
    automotiveSceneTs,
    /setScrollPaused/u,
    "automotive-scene.ts must pause WebGL rendering while scrolling is active",
  );
});

test("loadPaymentsRange splits a full page and refuses an incomplete day", async (t) => {
  const page = (n, tag) =>
    Array.from({ length: n }, (_, i) => ({ id: `${tag}-${i}` }));
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const query = new URL(url, "http://localhost").searchParams;
    const from = query.get("fromDate");
    const to = query.get("toDate");
    calls.push(`${from}..${to}`);
    if (from !== to) return Response.json({ payments: page(300, "full") });
    return Response.json({
      payments: page(from === "2026-12-09" ? 300 : 2, from),
    });
  });
  const rows = await loadPaymentsRange("2026-12-01", "2026-12-02");
  assert.deepEqual(calls, [
    "2026-12-01..2026-12-02",
    "2026-12-01..2026-12-01",
    "2026-12-02..2026-12-02",
  ]);
  assert.equal(rows.length, 4);
  await assert.rejects(
    loadPaymentsRange("2026-12-09", "2026-12-09"),
    /Batas 300 pembayaran per hari tercapai/u,
  );
});

test("trend ignores bookings outside the drawn range", () => {
  const row = (iso) => ({
    preferred_start_at: iso,
    confirmed_start_at: null,
    source: "guest_web",
  });
  const total = (bins) => bins.reduce((sum, b) => sum + b.web + b.manual, 0);
  const inside = row("2026-12-03T03:00:00.000Z");
  const later = row("2026-12-20T03:00:00.000Z");
  const earlier = row("2026-11-20T03:00:00.000Z");
  const lastYear = row("2025-12-03T03:00:00.000Z");
  assert.equal(total(trend([inside, later, earlier], "2026-12-01", "week")), 1);
  assert.equal(total(trend([inside, lastYear], "2026-12-01", "year")), 1);
  assert.equal(total(trend([inside], "2026-12-01", "day")), 0);
});

test("background video follows Back/Forward and cannot restart after it was paused", () => {
  const source = readFileSync(
    path.join(capsule, "src/scripts/main.ts"),
    "utf8",
  );
  // Swup skips the page animation for Back/Forward, so animation:out:start never fires there.
  const skipHook = source.match(
    /hooks\.on\("animation:skip",[\s\S]*?\n {2}\}\);/u,
  );
  assert.ok(skipHook, "Back/Forward visits need their own video hook");
  assert.match(skipHook[0], /syncBackgroundVideo\(/u);

  // Every pause must also drop the waiting canplay listener, or it plays the video later.
  assert.equal(source.match(/video\.pause\(\)/gu)?.length, 1);
  assert.match(
    source,
    /removeEventListener\("canplay", playWhenReady\);\s*video\.pause\(\);/u,
  );
});

test("public pages show the client logo and its files are served", async () => {
  for (const route of ["/", "/tentang/", "/dashboard/"]) {
    const html = await (await fetch(`${baseUrl}${route}`)).text();
    const panel = html.match(/data-panel="logo"[\s\S]*?<\/a>/u)?.[0] ?? "";
    assert.match(panel, /<img[^>]+pw-brand-logo/u, route);
    const files = new Set(panel.match(/\/images\/[\w-]+\.webp/gu));
    assert.equal(files.size, 2, `${route} offers two logo sizes`);
    for (const file of files) {
      const res = await fetch(`${baseUrl}${file}`);
      assert.equal(res.status, 200, file);
      assert.equal(res.headers.get("content-type"), "image/webp", file);
    }
  }
});

test("the client logo sits directly on the page, without a box behind it", async () => {
  for (const route of ["/", "/tentang/", "/dashboard/"]) {
    const html = await (await fetch(`${baseUrl}${route}`)).text();
    const tag = html.match(/<div[^>]*data-panel="logo"[^>]*>/u)?.[0] ?? "";
    assert.notEqual(tag, "", route);
    assert.doesNotMatch(tag, /pw-panel-surface/u, route);
  }
  const css = readFileSync(
    path.join(capsule, "src/styles/dashboard.css"),
    "utf8",
  );
  const rules = css.match(/\.pw-dash-logo-link[^{]*\{[^}]*\}/gu) ?? [];
  assert.ok(rules.length > 0);
  for (const rule of rules) {
    assert.doesNotMatch(rule, /background|border|box-shadow/u);
  }
});
