import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { createBackup, verifyBackupFile } from "../src/os/backup.mjs";
import {
  createGuestBooking,
  createWalkInBooking,
  getBookingById,
  getStaffCalendar,
  listBookings,
  transitionBooking,
  validateGuestBookingInput,
} from "../src/os/bookings.mjs";
import { openDatabase } from "../src/os/db.mjs";
import {
  CLIENT_DATA_GAPS,
  REPORTED_PRODUCTS,
  SERVICE_WORKFLOWS,
  TEAM_STRUCTURE,
  getOperationsProfile,
  getServiceWorkflow,
  isProductPubliclyPublishable,
} from "../src/os/operations-profile.mjs";
import { toWibDateString } from "../src/os/time.mjs";
import {
  createRequestHandler,
  handleFormPost,
  resetRateLimiter,
} from "../src/server-app.mjs";

const capsuleDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const distDir = path.join(capsuleDir, "dist");

async function loginCookie(baseUrl, email, password = "ProperworksDemo2026!") {
  const res = await fetch(`${baseUrl}/api/os/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie");
  return setCookie.split(";")[0];
}

const PUBLIC_TRUTHFULNESS_FORBIDDEN = Object.freeze([
  /crystal\s*shield/iu,
  /nippon/iu,
  /garansi\s*[35]\s*tahun/iu,
  /650\.?000/iu,
  /anti[-\s]?gores/iu,
  /gratis\s*pick[-\s]?up/iu,
]);

function futureWibDate(daysAhead) {
  return toWibDateString(
    new Date(Date.now() + daysAhead * 86_400_000).toISOString(),
  );
}

function getSeededActors(db) {
  const rows = db
    .prepare("SELECT id, email, name, role, active FROM users")
    .all();
  const byRole = {};
  for (const row of rows) {
    byRole[row.role] = { ...row, active: row.active === 1 };
  }
  return byRole;
}

async function callStatelessFormPost(fields) {
  resetRateLimiter();
  let statusCode = 0;
  let rawBody = "";
  const req = {
    method: "POST",
    headers: { "content-type": "application/json" },
    socket: { remoteAddress: "127.0.0.1" },
    body: fields,
  };
  const res = {
    writeHead(code) {
      statusCode = code;
    },
    end(chunk = "") {
      rawBody += String(chunk);
    },
  };
  await handleFormPost(req, res, "/api/space-rental-form");
  return { statusCode, body: JSON.parse(rawBody || "{}") };
}

test("SERVICE_WORKFLOWS encodes exact client-reported Wash (7), Coating (5), and PPF (5) stages", () => {
  assert.equal(SERVICE_WORKFLOWS.wash.stages.length, 7);
  assert.match(SERVICE_WORKFLOWS.wash.stages[0], /pick up \+ checklist/iu);
  assert.match(SERVICE_WORKFLOWS.wash.stages[6], /antar/iu);
  assert.equal(SERVICE_WORKFLOWS.coating.stages.length, 5);
  assert.equal(SERVICE_WORKFLOWS.ppf.stages.length, 5);
  assert.equal(getServiceWorkflow("wash")?.stages.length, 7);
  assert.equal(getServiceWorkflow("unknown"), null);
});

test("REPORTED_PRODUCTS blocks public publishing until spelling and warranty T&Cs are verified", () => {
  assert.equal(REPORTED_PRODUCTS.length, 2);
  for (const product of REPORTED_PRODUCTS) {
    assert.equal(isProductPubliclyPublishable(product), false);
  }
  assert.equal(
    isProductPubliclyPublishable({
      brandReported: "Verified Brand",
      spellingVerified: true,
      termsVerified: true,
    }),
    true,
  );
});

test("TEAM_STRUCTURE totals 6 staff with unverified P2 authorities and CLIENT_DATA_GAPS tracks P0/P1/P2 BELUM_ADA items", () => {
  const totalHeadcount = TEAM_STRUCTURE.reduce((sum, g) => sum + g.count, 0);
  assert.equal(totalHeadcount, 6);
  assert.equal(
    TEAM_STRUCTURE.every((g) => g.authorityVerified === false),
    true,
  );
  assert.equal(
    CLIENT_DATA_GAPS.every((g) => g.status === "BELUM_ADA"),
    true,
  );
  assert.equal(
    CLIENT_DATA_GAPS.some(
      (g) =>
        g.priority === "P1" && /insight IG\/FB\/TikTok 90 hari/iu.test(g.topic),
    ),
    true,
  );
  assert.equal(
    CLIENT_DATA_GAPS.some(
      (g) => g.priority === "P2" && /kewenangan tiap staf/iu.test(g.topic),
    ),
    true,
  );
  assert.equal(
    CLIENT_DATA_GAPS.some(
      (g) => g.priority === "P0" && /periode biaya pemasaran/iu.test(g.topic),
    ),
    true,
  );
});

test("getOperationsProfile omits commercial notes, G2 gaps, and unverified product notes for technician while returning workflows", () => {
  const techProfile = getOperationsProfile({
    id: "t1",
    role: "technician",
    active: true,
  });
  assert.equal(techProfile.workflows.wash.stages.length, 7);
  assert.equal(techProfile.commercialContext, null);
  assert.deepEqual(techProfile.reportedProducts, []);
  assert.deepEqual(techProfile.dataGaps, []);

  const staffProfile = getOperationsProfile({
    id: "s1",
    role: "staff",
    active: true,
  });
  assert.equal(
    staffProfile.commercialContext.bookingPolicy,
    "all_services_require_booking",
  );
  assert.equal(
    staffProfile.commercialContext.marketingSpendPeriod,
    "BELUM_ADA",
  );
  assert.equal(
    staffProfile.commercialContext.invoiceSystemReported,
    "aplikasi POS",
  );
  assert.equal(
    staffProfile.reportedProducts.every((p) => p.publishable === false),
    true,
  );
});

test("Migration v3 persists guest referral_channel and manual pickup/delivery flags with safe defaults", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const tomorrow = futureWibDate(2);

    const withPickup = createGuestBooking(db, {
      name: "Budi Contoh",
      phone: "0812-1000-2001",
      email: "budi.demo@example.com",
      contactPreference: "whatsapp",
      serviceName: "Nano Ceramic Coating",
      preferredDate: tomorrow,
      preferredTime: "10:00",
      vehicleCount: 1,
      notes: "Toyota Fortuner hitam — contoh demo",
      referralChannel: "sales_dealer",
      pickupRequested: true,
      deliveryRequested: true,
      pickupNotes: "Jemput di Jl. Contoh Demo No. 1",
    });
    assert.equal(withPickup.status, "pending");

    const detail = getBookingById(db, staff, withPickup.id);
    assert.equal(detail.booking.status, "pending");
    assert.equal(detail.booking.referral_channel, "sales_dealer");
    assert.equal(detail.booking.pickup_requested, true);
    assert.equal(detail.booking.delivery_requested, true);
    assert.equal(
      detail.booking.pickup_notes,
      "Jemput di Jl. Contoh Demo No. 1",
    );

    const defaultsOnly = createGuestBooking(db, {
      name: "Siti Default",
      phone: "0812-1000-2002",
      email: "siti.demo@example.com",
      contactPreference: "whatsapp",
      serviceName: "Premium Wash",
      preferredDate: tomorrow,
      preferredTime: "11:00",
      vehicleCount: 1,
      notes: "Honda Civic putih — tanpa pickup",
    });
    const defaultDetail = getBookingById(db, staff, defaultsOnly.id);
    assert.equal(defaultDetail.booking.referral_channel, "direct");
    assert.equal(defaultDetail.booking.pickup_requested, false);
    assert.equal(defaultDetail.booking.delivery_requested, false);
    assert.equal(defaultDetail.booking.pickup_notes, "");
  } finally {
    db.close();
  }
});

test("Walk-in booking persists referral/pickup flags and transitionBooking updates them cleanly", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const startDay = futureWibDate(3);
    const endDay = futureWibDate(4);

    const walkIn = createWalkInBooking(db, staff, {
      customer: {
        fullName: "Andi Dealer",
        phone: "0813-4444-5555",
      },
      vehicle: {
        plateNumber: "AG 2026 PW",
        makeModel: "Toyota Innova Zenix",
        color: "Hitam",
      },
      serviceName: "Nano Ceramic Coating",
      startDate: startDay,
      startTime: "09:00",
      estimatedEndDate: endDay,
      estimatedEndTime: "16:00",
      referralChannel: "whatsapp",
      pickupRequested: true,
      deliveryRequested: false,
      pickupNotes: "Konfirmasi titik jemput via WA staf",
    });
    assert.equal(walkIn.referral_channel, "whatsapp");
    assert.equal(walkIn.pickup_requested, true);
    assert.equal(walkIn.delivery_requested, false);
    assert.equal(walkIn.pickup_notes, "Konfirmasi titik jemput via WA staf");

    const updated = transitionBooking(db, staff, walkIn.id, {
      action: "reschedule",
      expectedVersion: walkIn.version,
      confirmedDate: startDay,
      confirmedTime: "10:00",
      estimatedEndDate: endDay,
      estimatedEndTime: "17:00",
      pickupRequested: false,
      deliveryRequested: true,
      pickupNotes: "Antar selesai jam 17:00 WIB setelah konfirmasi",
    });
    assert.equal(updated.pickup_requested, false);
    assert.equal(updated.delivery_requested, true);
    assert.equal(
      updated.pickup_notes,
      "Antar selesai jam 17:00 WIB setelah konfirmasi",
    );
  } finally {
    db.close();
  }
});

test("Technician sees boolean pickup/delivery flags and referral_channel but NEVER receives pickup_notes PII", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);
    const day = futureWibDate(2);

    const guest = createGuestBooking(db, {
      name: "Rahasia Alamat",
      phone: "0819-7777-1111",
      email: "alamat.rahasia@example.com",
      contactPreference: "whatsapp",
      serviceName: "Paint Protection Film (PPF)",
      preferredDate: day,
      preferredTime: "09:00",
      vehicleCount: 1,
      notes: "Porsche 911 — demo",
      referralChannel: "sales_dealer",
      pickupRequested: true,
      deliveryRequested: true,
      pickupNotes: "Jl. Rumah Pribadi Rahasia No. 99 Kediri",
    });

    transitionBooking(db, staff, guest.id, {
      action: "confirm",
      expectedVersion: 1,
      confirmedDate: day,
      confirmedTime: "09:00",
      estimatedEndDate: day,
      estimatedEndTime: "17:00",
    });

    const techList = listBookings(db, technician);
    const techListItem = techList.find((row) => row.id === guest.id);
    assert.ok(techListItem);
    assert.equal(techListItem.referral_channel, "sales_dealer");
    assert.equal(techListItem.pickup_requested, true);
    assert.equal(techListItem.delivery_requested, true);
    assert.equal("pickup_notes" in techListItem, false);

    const techDetail = getBookingById(db, technician, guest.id);
    assert.equal(techDetail.booking.pickup_requested, true);
    assert.equal(techDetail.booking.delivery_requested, true);
    assert.equal("pickup_notes" in techDetail.booking, false);

    const techCal = getStaffCalendar(db, technician, {
      fromDate: day,
      toDate: day,
    });
    const techCalItem = techCal.items.find((row) => row.id === guest.id);
    assert.ok(techCalItem);
    assert.equal(techCalItem.pickup_requested, true);
    assert.equal(techCalItem.delivery_requested, true);
    assert.equal("pickup_notes" in techCalItem, false);
  } finally {
    db.close();
  }
});

test("validateGuestBookingInput and stateless handleFormPost reject invalid referral_channel, invalid boolean flags, and oversized pickup_notes", async () => {
  const day = futureWibDate(3);
  const basePayload = {
    name: "Tester Validasi",
    phone: "0812-3333-4444",
    email: "tester@example.com",
    contactPreference: "whatsapp",
    serviceName: "Premium Wash",
    preferredDate: day,
    preferredTime: "10:00",
    vehicleCount: 1,
    notes: "Honda Brio — demo",
  };

  assert.throws(
    () =>
      validateGuestBookingInput({
        ...basePayload,
        referralChannel: "bot_spam",
      }),
    (err) => err.statusCode === 400 && err.code === "INVALID_REFERRAL_CHANNEL",
  );

  assert.throws(
    () =>
      validateGuestBookingInput({
        ...basePayload,
        pickupRequested: "maybe",
      }),
    (err) => err.statusCode === 400 && err.code === "INVALID_INPUT",
  );

  assert.throws(
    () =>
      validateGuestBookingInput({
        ...basePayload,
        pickupNotes: "x".repeat(501),
      }),
    (err) => err.statusCode === 400 && err.code === "INVALID_INPUT",
  );

  const badChannelRes = await callStatelessFormPost({
    name: "Tester Validasi",
    phone: "0812-3333-4444",
    email: "tester@example.com",
    contact_preference: "whatsapp",
    rental_space: "Premium Wash",
    event_date: day,
    preferred_time: "10:00",
    guest_count: "1",
    event_desc: "Honda Brio — demo",
    referral_channel: "bot_spam",
  });
  assert.equal(badChannelRes.statusCode, 400);

  const oversizedNotesRes = await callStatelessFormPost({
    name: "Tester Validasi",
    phone: "0812-3333-4444",
    email: "tester@example.com",
    contact_preference: "whatsapp",
    rental_space: "Premium Wash",
    event_date: day,
    preferred_time: "10:00",
    guest_count: "1",
    event_desc: "Honda Brio — demo",
    pickup_requested: "1",
    pickup_notes: "a".repeat(501),
  });
  assert.equal(oversizedNotesRes.statusCode, 400);
});

test("verifyBackupFile validates v3 bookings columns while remaining backward compatible with v2 backups", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-v3-backup-"));
  const dbPath = path.join(dir, "properworks.sqlite");
  const db = openDatabase({ dbPath, seed: true });
  try {
    const { owner } = getSeededActors(db);
    const created = await createBackup(db, dbPath, owner);
    const backupFile = path.join(dir, "backups", created.filename);

    // Valid v3 backup passes
    verifyBackupFile(backupFile);

    // Tamper: drop a v3 column while schema_migrations still claims v3
    const tamper = new DatabaseSync(backupFile);
    try {
      tamper.exec("ALTER TABLE bookings DROP COLUMN pickup_notes;");
    } finally {
      tamper.close();
    }
    assert.throws(
      () => verifyBackupFile(backupFile),
      (err) => err.statusCode === 400 && err.code === "INVALID_BACKUP",
    );

    // Backward compatibility: if schema_migrations max_version is 2 (pre-v3 backup), it passes without v3 columns
    const v2Downgrade = new DatabaseSync(backupFile);
    try {
      v2Downgrade.exec("DELETE FROM schema_migrations WHERE version >= 3;");
    } finally {
      v2Downgrade.close();
    }
    verifyBackupFile(backupFile);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Public content registry reflects verified Wash/Coating/PPF workflows and booking-only schedule", () => {
  const source = readFileSync(
    path.join(capsuleDir, "src/content/properworks.ts"),
    "utf8",
  );

  // Verified Premium Wash inclusions (bukan cuci reguler kilat)
  assert.match(source, /vakum interior/iu);
  assert.match(source, /ruang mesin/iu);
  assert.match(source, /blower/iu);
  assert.match(source, /sealant wax/iu);
  assert.match(source, /semir ban/iu);
  assert.match(source, /wajib reservasi|melalui reservasi \(booking\)/iu);

  // Verified Coating & PPF workflows
  assert.match(source, /polishing/iu);
  assert.match(source, /detailing eksterior/iu);
  assert.match(source, /interior/iu);
  assert.match(source, /nano ceramic coating/iu);
  assert.match(source, /pasang PPF|pemasangan PPF/iu);
  assert.match(source, /curing/iu);

  // PACKAGES_CONTENT.tiers[0] ("wash") marks Pembersihan Interior (index 4) and Opsi Pickup (index 13) true
  const washTierMatch = /id:\s*"wash",[\s\S]*?included:\s*\[([\s\S]*?)\]/u.exec(
    source,
  );
  assert.ok(washTierMatch, "Expected wash tier in PACKAGES_CONTENT.tiers");
  const washIncluded = washTierMatch[1]
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token === "true" || token === "false")
    .map((token) => token === "true");
  assert.equal(washIncluded.length, 14);
  assert.equal(
    washIncluded[4],
    true,
    "Premium Wash must include Pembersihan Interior (vakum interior & dressing panel)",
  );
  assert.equal(
    washIncluded[13],
    true,
    "Premium Wash must include Opsi Pickup (Konfirmasi Staf)",
  );
});

test("Public content registry enforces SPDS v2.5 truthfulness guard (zero unverified brands, warranty years, or internal spend)", () => {
  const source = readFileSync(
    path.join(capsuleDir, "src/content/properworks.ts"),
    "utf8",
  );
  for (const pattern of PUBLIC_TRUTHFULNESS_FORBIDDEN) {
    assert.doesNotMatch(
      source,
      pattern,
      `Forbidden unverified claim pattern matched in src/content/properworks.ts: ${pattern}`,
    );
  }
});

test("HTTP E2E: /api/os/operations/profile enforces auth + RBAC and public booking round-trips referral/pickup with technician redaction", async () => {
  resetRateLimiter();
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-phase2b-http-"));
  const dbPath = path.join(dir, "properworks.sqlite");
  const handler = createRequestHandler(distDir, { dbPath, seed: true });
  const server = http.createServer((req, res) => {
    void handler(req, res);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unauthenticated /api/os/operations/profile -> 401
    const unauthRes = await fetch(`${baseUrl}/api/os/operations/profile`);
    assert.equal(unauthRes.status, 401);

    // 2. Staff sees full profile (workflows, 6-person team, unpublishable products, BELUM_ADA gaps)
    const staffCookie = await loginCookie(baseUrl, "staff@properworks.local");
    const staffProfileRes = await fetch(
      `${baseUrl}/api/os/operations/profile`,
      {
        headers: { Cookie: staffCookie },
      },
    );
    assert.equal(staffProfileRes.status, 200);
    const staffProfile = await staffProfileRes.json();
    assert.equal(staffProfile.workflows.wash.stages.length, 7);
    assert.equal(staffProfile.workflows.coating.stages.length, 5);
    assert.equal(staffProfile.workflows.ppf.stages.length, 5);
    assert.equal(
      staffProfile.teamStructure.reduce((sum, g) => sum + g.count, 0),
      6,
    );
    assert.equal(staffProfile.reportedProducts.length, 2);
    assert.equal(
      staffProfile.reportedProducts.every((p) => p.publishable === false),
      true,
    );
    assert.ok(staffProfile.dataGaps.length >= 15);
    assert.equal(
      staffProfile.dataGaps.every((g) => g.status === "BELUM_ADA"),
      true,
    );

    // 3. Technician sees workflows & teamStructure, NEVER commercialContext/reportedProducts/dataGaps
    const techCookie = await loginCookie(baseUrl, "tech@properworks.local");
    const techProfileRes = await fetch(`${baseUrl}/api/os/operations/profile`, {
      headers: { Cookie: techCookie },
    });
    assert.equal(techProfileRes.status, 200);
    const techProfile = await techProfileRes.json();
    assert.equal(techProfile.workflows.wash.stages.length, 7);
    assert.equal(techProfile.teamStructure.length, 4);
    assert.equal(techProfile.commercialContext, null);
    assert.deepEqual(techProfile.reportedProducts, []);
    assert.deepEqual(techProfile.dataGaps, []);

    // 4. Guest submits booking with sales_dealer + pickup/delivery + pickup_notes
    const day = futureWibDate(3);
    const formBody = new URLSearchParams({
      name: "Klien Dealer Demo",
      email: "dealer.demo@example.com",
      phone: "0812-8888-9999",
      contact_preference: "whatsapp",
      rental_space: "Premium Wash",
      event_date: day,
      preferred_time: "10:00",
      guest_count: "1",
      event_desc: "Toyota Zenix putih — demo pickup",
      referral_channel: "sales_dealer",
      pickup_requested: "1",
      delivery_requested: "1",
      pickup_notes: "Dealer Demo Kediri",
    });
    const guestRes = await fetch(`${baseUrl}/api/space-rental-form/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody.toString(),
    });
    assert.equal(guestRes.status, 200);
    const guestJson = await guestRes.json();
    assert.match(guestJson.referenceCode, /^PW-REQ-/u);

    const listRes = await fetch(`${baseUrl}/api/os/bookings?status=pending`, {
      headers: { Cookie: staffCookie },
    });
    assert.equal(listRes.status, 200);
    const { bookings } = await listRes.json();
    const created = bookings.find(
      (b) => b.reference_code === guestJson.referenceCode,
    );
    assert.ok(created);

    const staffDetailRes = await fetch(
      `${baseUrl}/api/os/bookings/${created.id}`,
      {
        headers: { Cookie: staffCookie },
      },
    );
    assert.equal(staffDetailRes.status, 200);
    const staffDetail = await staffDetailRes.json();
    assert.equal(staffDetail.booking.referral_channel, "sales_dealer");
    assert.equal(staffDetail.booking.pickup_requested, true);
    assert.equal(staffDetail.booking.delivery_requested, true);
    assert.equal(staffDetail.booking.pickup_notes, "Dealer Demo Kediri");

    // Staff confirms booking
    const confirmRes = await fetch(
      `${baseUrl}/api/os/bookings/${created.id}/transition`,
      {
        method: "POST",
        headers: {
          Cookie: staffCookie,
          "Content-Type": "application/json",
          "X-Requested-With": "ProperworksOS",
        },
        body: JSON.stringify({
          action: "confirm",
          expectedVersion: staffDetail.booking.version,
          confirmedDate: day,
          confirmedTime: "10:00",
          estimatedEndDate: day,
          estimatedEndTime: "12:00",
        }),
      },
    );
    assert.equal(confirmRes.status, 200);

    // Technician sees pickup_requested: true WITHOUT pickup_notes
    const techDetailRes = await fetch(
      `${baseUrl}/api/os/bookings/${created.id}`,
      {
        headers: { Cookie: techCookie },
      },
    );
    assert.equal(techDetailRes.status, 200);
    const techDetail = await techDetailRes.json();
    assert.equal(techDetail.booking.referral_channel, "sales_dealer");
    assert.equal(techDetail.booking.pickup_requested, true);
    assert.equal(techDetail.booking.delivery_requested, true);
    assert.equal("pickup_notes" in techDetail.booking, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    handler.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Built dist/ HTML across all 8 public routes leaks zero unverified claims and reflects verified workflows", () => {
  const publicHtmlFiles = [
    "index.html",
    "dashboard/index.html",
    "tentang/index.html",
    "layanan/index.html",
    "standar-proses/index.html",
    "paket/index.html",
    "reservasi/index.html",
    "edukasi/index.html",
  ];

  for (const rel of publicHtmlFiles) {
    const filePath = path.join(distDir, rel);
    assert.equal(
      existsSync(filePath),
      true,
      `Missing built public HTML file: ${rel}`,
    );
    const html = readFileSync(filePath, "utf8");
    for (const pattern of PUBLIC_TRUTHFULNESS_FORBIDDEN) {
      assert.doesNotMatch(
        html,
        pattern,
        `Forbidden unverified claim pattern ${pattern} leaked in built dist/${rel}`,
      );
    }
  }

  const layananHtml = readFileSync(
    path.join(distDir, "layanan/index.html"),
    "utf8",
  );
  assert.match(layananHtml, /vakum interior/iu);
  assert.match(layananHtml, /sealant wax/iu);
});

test("Final Review Fix #1: manual booking omits stale hidden pickupNotes when pickup and delivery are both unchecked", async () => {
  const apiClient = await import("../src/components/overview/api-client.ts");
  assert.equal(typeof apiClient.resolveManualPickupNotes, "function");
  assert.equal(
    apiClient.resolveManualPickupNotes(false, false, "Jl. Rahasia Lama No. 1"),
    undefined,
  );
  assert.equal(
    apiClient.resolveManualPickupNotes(true, false, "  Jl. Demo No. 2  "),
    "Jl. Demo No. 2",
  );
  assert.equal(
    apiClient.resolveManualPickupNotes(false, true, "  Antar sore WIB  "),
    "Antar sore WIB",
  );
  assert.equal(
    apiClient.resolveManualPickupNotes(true, true, "   "),
    undefined,
  );

  const bookingsViewSrc = readFileSync(
    path.join(capsuleDir, "src/components/overview/BookingsView.tsx"),
    "utf8",
  );
  assert.match(bookingsViewSrc, /resolveManualPickupNotes\(/u);
});
