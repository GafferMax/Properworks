import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createRequestHandler } from "../src/server-app.mjs";
import membershipHandler from "../api/membership-signup-form.js";
import spaceRentalHandler from "../api/space-rental-form.js";

const capsule = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

let server;
let baseUrl;

before(async () => {
  const handler = createRequestHandler(capsule);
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
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
});

const routes = [
  "/",
  "/about/",
  "/about",
  "/dashboard/",
  "/membership/",
  "/rent-the-space/",
  "/social-amenities/",
  "/upcoming-events/",
  "/vehicle-amenities/",
];

for (const route of routes) {
  test(`serves HTML route ${route}`, async () => {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") || "", /^text\/html/u);
    const html = await res.text();
    assert.match(html, /id="swup"/u);
    assert.match(html, /PROTOTYPE/u);
    assert.match(html, /By Sentra Artificial Intelligence/u);
  });
}

test("serves GET /api/weather/, /api/events/, and /api/car-of-the-month/ as JSON", async () => {
  const weatherRes = await fetch(`${baseUrl}/api/weather/`);
  assert.equal(weatherRes.status, 200);
  assert.match(weatherRes.headers.get("content-type") || "", /application\/json/u);
  const weather = await weatherRes.json();
  assert.equal(weather.location, "Kediri");
  assert.equal(typeof weather.temperature, "number");
  assert.equal(typeof weather.condition_code, "number");

  const eventsRes = await fetch(`${baseUrl}/api/events/`);
  assert.equal(eventsRes.status, 200);
  const events = await eventsRes.json();
  assert.ok(Array.isArray(events.events));

  const cotmRes = await fetch(`${baseUrl}/api/car-of-the-month/`);
  assert.equal(cotmRes.status, 200);
  const cotm = await cotmRes.json();
  assert.equal(typeof cotm.car?.name, "string");
  assert.equal(typeof cotm.car?.make, "string");
});

test("serves static _astro module with ?dpl= query and MP4 Range request", async () => {
  const jsRes = await fetch(
    `${baseUrl}/_astro/stores.BkC-yu3g.js?dpl=dpl_3hTDEzovHyQvpy3orjUrmyLUUGof`,
  );
  assert.equal(jsRes.status, 200);
  assert.match(jsRes.headers.get("content-type") || "", /javascript/u);
  await jsRes.text();

  const videoRes = await fetch(`${baseUrl}/videos/background-video.mp4`, {
    headers: { Range: "bytes=0-1023" },
  });
  assert.equal(videoRes.status, 206);
  assert.equal(videoRes.headers.get("content-type"), "video/mp4");
  assert.match(videoRes.headers.get("content-range") || "", /^bytes 0-1023\//u);
  const buf = await videoRes.arrayBuffer();
  assert.equal(buf.byteLength, 1024);
});

test("resolves missing responsive _astro srcset image variants to sibling webp on disk", async () => {
  const mclarenRes = await fetch(
    `${baseUrl}/_astro/blue-mclaren.QpD4YwAy_Z2kLWfb.webp`,
  );
  assert.equal(mclarenRes.status, 200);
  assert.equal(mclarenRes.headers.get("content-type"), "image/webp");
  await mclarenRes.arrayBuffer();

  const porscheRes = await fetch(
    `${baseUrl}/_astro/porsche-closeup.CLrP_PCO_Z18r6y7.webp`,
  );
  assert.equal(porscheRes.status, 200);
  assert.equal(porscheRes.headers.get("content-type"), "image/webp");
  await porscheRes.arrayBuffer();

  const missingRes = await fetch(
    `${baseUrl}/_astro/nonexistent-image.AbCdEf12_999999.webp`,
  );
  assert.equal(missingRes.status, 404);
  await missingRes.text();

  const imgWebpRes = await fetch(`${baseUrl}/images/01-pearl-1536.webp`);
  assert.equal(imgWebpRes.status, 200);
  assert.equal(imgWebpRes.headers.get("content-type"), "image/webp");
  await imgWebpRes.arrayBuffer();

  const imgWideRes = await fetch(`${baseUrl}/images/11-innova-1920.webp`);
  assert.equal(imgWideRes.status, 200);
  assert.equal(imgWideRes.headers.get("content-type"), "image/webp");
  await imgWideRes.arrayBuffer();

  const imgPngRes = await fetch(`${baseUrl}/images/pw-bmw-polisher.png`);
  assert.equal(imgPngRes.status, 200);
  assert.equal(imgPngRes.headers.get("content-type"), "image/png");
  await imgPngRes.arrayBuffer();
});

test("POST /api/membership-signup-form/ validates fields, honeypot, and returns expected schema", async () => {
  const validForm = new FormData();
  validForm.set("name", "Test Member");
  validForm.set("email", "member@example.com");
  validForm.set("phone", "555-0100");
  validForm.set("contact_preference", "email");
  validForm.set("membership_tier", "standard");
  validForm.set("secret_field", "");

  const okRes = await fetch(`${baseUrl}/api/membership-signup-form/`, {
    method: "POST",
    body: validForm,
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(typeof okJson?.message?.messageHeader, "string");
  assert.equal(typeof okJson?.message?.messageBody, "string");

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
  const botJson = await botRes.json();
  assert.equal(typeof botJson?.message, "string");
});

test("POST /api/space-rental-form/ validates required fields and returns expected schema", async () => {
  const form = new FormData();
  form.set("name", "Event Host");
  form.set("email", "host@example.com");
  form.set("phone", "555-0199");
  form.set("contact_preference", "phone");
  form.set("rental_space", "The Main Floor");
  form.set("event_date", "2026-12-30");
  form.set("guest_count", "40");
  form.set("event_desc", "Private gathering");
  form.set("secret_field", "");

  const okRes = await fetch(`${baseUrl}/api/space-rental-form/`, {
    method: "POST",
    body: form,
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(typeof okJson?.message?.messageHeader, "string");

  const missingForm = new FormData();
  missingForm.set("name", "Incomplete");
  const badRes = await fetch(`${baseUrl}/api/space-rental-form/`, {
    method: "POST",
    body: missingForm,
  });
  assert.equal(badRes.status, 400);
  const badJson = await badRes.json();
  assert.equal(typeof badJson?.message, "string");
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
      rawBody += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
    },
  };
  await handler(req, res);
  return { statusCode, headers, json: JSON.parse(rawBody) };
}

test("Vercel serverless form handlers enforce POST and validate payloads", async () => {
  const getMembership = await invokeVercelHandler(membershipHandler, {
    method: "GET",
    headers: {},
  });
  assert.equal(getMembership.statusCode, 405);

  const okMembership = await invokeVercelHandler(membershipHandler, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: {
      name: "Budi Santoso",
      email: "budi@example.com",
      phone: "081200000000",
      contact_preference: "whatsapp",
      secret_field: "",
    },
  });
  assert.equal(okMembership.statusCode, 200);
  assert.equal(typeof okMembership.json?.message?.messageHeader, "string");

  const getRental = await invokeVercelHandler(spaceRentalHandler, {
    method: "GET",
    headers: {},
  });
  assert.equal(getRental.statusCode, 405);

  const okRental = await invokeVercelHandler(spaceRentalHandler, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: {
      name: "Budi Santoso",
      email: "budi@example.com",
      phone: "081200000000",
      contact_preference: "whatsapp",
      rental_space: "Nano Ceramic Coating",
      event_date: "2026-12-30",
      guest_count: "1",
      event_desc: "Inspeksi cat dan coating",
      secret_field: "",
    },
  });
  assert.equal(okRental.statusCode, 200);
  assert.equal(typeof okRental.json?.message?.messageHeader, "string");

  const badRental = await invokeVercelHandler(spaceRentalHandler, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { name: "Incomplete" },
  });
  assert.equal(badRental.statusCode, 400);
});

test("serves _astro/pw-scroll.css and enforces conflict-free smooth scroll markup", async () => {
  const cssRes = await fetch(`${baseUrl}/_astro/pw-scroll.css`);
  assert.equal(cssRes.status, 200);
  assert.match(cssRes.headers.get("content-type") || "", /^text\/css/u);
  const css = await cssRes.text();
  assert.match(css, /scroll-margin-top:/u);
  assert.match(css, /prefers-reduced-motion:\s*reduce/u);
  assert.match(css, /scroll-behavior:\s*auto/u);

  for (const route of routes) {
    const res = await fetch(`${baseUrl}${route}`);
    const html = await res.text();
    assert.match(html, /\/_astro\/pw-scroll\.css/u, `${route} links pw-scroll.css`);
    assert.doesNotMatch(
      html,
      /data-scroll-wrapper=""[^>]*\bscroll-smooth\b/u,
      `${route} has no conflicting CSS scroll-smooth on Lenis wrapper`,
    );
  }

  const dashRes = await fetch(`${baseUrl}/dashboard/`);
  const dashHtml = await dashRes.text();
  assert.doesNotMatch(dashHtml, /data-lenis-prevent/u);
  assert.match(dashHtml, /pw-dash-scroll[^>]*data-scroll-wrapper=""/u);
  assert.match(dashHtml, /data-scroll-content=""/u);
});
