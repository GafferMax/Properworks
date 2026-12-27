import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { listAuditLogs } from "../src/os/audit.mjs";
import { createBackup, verifyBackupFile } from "../src/os/backup.mjs";
import {
  buildWhatsappClickToChatUrl,
  createGuestBooking,
  createWalkInBooking,
  getBookingById,
  getStaffCalendar,
  listBookings,
  recordBookingContact,
  transitionBooking,
} from "../src/os/bookings.mjs";
import {
  addVehicle,
  createCustomer,
  getCustomerDetail,
  listCustomers,
  listVehicles,
  normalizePhoneId,
  normalizePlate,
  updateCustomer,
  updateCustomerConsent,
} from "../src/os/customers.mjs";
import { openDatabase } from "../src/os/db.mjs";
import { createOsContext } from "../src/os/router.mjs";
import { toWibDateString } from "../src/os/time.mjs";
import { createRequestHandler, resetRateLimiter } from "../src/server-app.mjs";

const capsuleDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const distDir = path.join(capsuleDir, "dist");

function futureWibDate(daysAhead) {
  return toWibDateString(
    new Date(Date.now() + daysAhead * 86_400_000).toISOString(),
  );
}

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

test("normalizePhoneId canonicalizes Indonesian phone formats", () => {
  assert.equal(normalizePhoneId("0812-3456-7890"), "6281234567890");
  assert.equal(normalizePhoneId("+62 812 3456 7890"), "6281234567890");
  assert.equal(normalizePhoneId("62812 3456 7890"), "6281234567890");
  assert.equal(normalizePhoneId("081234567890"), "6281234567890");
  assert.throws(
    () => normalizePhoneId("123"),
    (err) => err.statusCode === 400 && err.code === "INVALID_PHONE",
  );
});

test("normalizePlate canonicalizes license plate strings", () => {
  assert.equal(normalizePlate("ag 1234 xy"), "AG1234XY");
  assert.equal(normalizePlate("AG-1234-XY"), "AG1234XY");
  assert.equal(normalizePlate("  b 99 z  "), "B99Z");
  assert.throws(
    () => normalizePlate("!@#"),
    (err) => err.statusCode === 400 && err.code === "INVALID_PLATE",
  );
});

test("createCustomer enforces unique normalized phone and records audit log", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const created = createCustomer(db, staff, {
      fullName: "Raka Pratama",
      phone: "0812-3456-7890",
      email: "raka@example.com",
      notes: "Pelanggan demo sintetis",
    });
    assert.equal(created.phone_normalized, "6281234567890");
    assert.equal(created.promo_consent, false);
    assert.equal(created.promo_opt_out, false);

    assert.throws(
      () =>
        createCustomer(db, staff, {
          fullName: "Duplikat Nomor",
          phone: "+62 812 3456 7890",
        }),
      (err) => err.statusCode === 409 && err.code === "DUPLICATE_PHONE",
    );

    const updated = updateCustomer(db, staff, created.id, {
      notes: "Preferensi WhatsApp pagi",
    });
    assert.equal(updated.notes, "Preferensi WhatsApp pagi");

    const logs = listAuditLogs(db, { limit: 10 });
    assert.equal(
      logs.some(
        (l) => l.action === "customer.create" && l.entity_id === created.id,
      ),
      true,
    );
    assert.equal(
      logs.some(
        (l) => l.action === "customer.update" && l.entity_id === created.id,
      ),
      true,
    );
  } finally {
    db.close();
  }
});

test("addVehicle links multiple vehicles per customer and rejects duplicate normalized plate", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const customer = createCustomer(db, staff, {
      fullName: "Nadia Kusuma",
      phone: "0813-2222-3333",
    });
    const v1 = addVehicle(db, staff, customer.id, {
      plateNumber: "AG 1234 XY",
      makeModel: "Toyota Innova Zenix",
      color: "Hitam",
      year: 2024,
    });
    const v2 = addVehicle(db, staff, customer.id, {
      plateNumber: "AG 5678 AB",
      makeModel: "Honda HR-V",
      color: "Putih",
    });
    assert.equal(v1.plate_normalized, "AG1234XY");
    assert.equal(v2.customer_id, customer.id);

    assert.throws(
      () =>
        addVehicle(db, staff, customer.id, {
          plateNumber: "ag1234xy",
          makeModel: "Duplikat Plat",
        }),
      (err) => err.statusCode === 409 && err.code === "DUPLICATE_PLATE",
    );

    const detail = getCustomerDetail(db, staff, customer.id);
    assert.equal(detail.vehicles.length, 2);
    assert.deepEqual(detail.bookings, []);

    const logs = listAuditLogs(db, { limit: 10 });
    assert.equal(
      logs.some((l) => l.action === "vehicle.create" && l.entity_id === v1.id),
      true,
    );
  } finally {
    db.close();
  }
});

test("updateCustomerConsent enforces opt-out priority over promo consent and audits actor", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const customer = createCustomer(db, staff, {
      fullName: "Dimas Saputra",
      phone: "0815-9999-0001",
      promoConsent: true,
    });
    assert.equal(customer.promo_consent, true);

    const optedOut = updateCustomerConsent(db, staff, customer.id, {
      promoConsent: true,
      promoOptOut: true,
    });
    assert.equal(optedOut.promo_opt_out, true);
    assert.equal(optedOut.promo_consent, false);
    assert.ok(optedOut.consent_updated_at);
    assert.equal(optedOut.consent_updated_by, staff.id);

    // Sticky opt-out: attempting to grant promoConsent without explicitly clearing promoOptOut stays opted out
    const stillOptedOut = updateCustomerConsent(db, staff, customer.id, {
      promoConsent: true,
    });
    assert.equal(stillOptedOut.promo_opt_out, true);
    assert.equal(stillOptedOut.promo_consent, false);

    const consentOnlyList = listCustomers(db, staff, { consentOnly: true });
    assert.equal(
      consentOnlyList.some((c) => c.id === customer.id),
      false,
    );

    const logs = listAuditLogs(db, { limit: 10 });
    const consentLog = logs.find(
      (l) =>
        l.action === "customer.consent_update" && l.entity_id === customer.id,
    );
    assert.ok(consentLog);
    assert.equal(consentLog.actor_user_id, staff.id);

    // DB-level CHECK invariant rejects direct SQL contradiction
    assert.throws(() => {
      db.prepare(
        "UPDATE customers SET promo_opt_out = 1, promo_consent = 1 WHERE id = ?",
      ).run(customer.id);
    });
  } finally {
    db.close();
  }
});

test("RBAC denies technician customer PII while allowing redacted vehicle lookups", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);
    const customer = createCustomer(db, staff, {
      fullName: "Rahasia Klien",
      phone: "0819-8888-7777",
      email: "rahasia@example.com",
    });
    addVehicle(db, staff, customer.id, {
      plateNumber: "AG 7777 PW",
      makeModel: "Porsche Macan",
      color: "Abu-abu",
    });

    assert.throws(
      () => listCustomers(db, technician),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );
    assert.throws(
      () => getCustomerDetail(db, technician, customer.id),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );
    assert.throws(
      () =>
        createCustomer(db, technician, {
          fullName: "Ilegal",
          phone: "0811-1111-1111",
        }),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    const techVehicles = listVehicles(db, technician, { q: "7777" });
    assert.equal(techVehicles.length, 1);
    assert.equal(techVehicles[0].plate_number, "AG 7777 PW");
    assert.equal(techVehicles[0].make_model, "Porsche Macan");
    assert.equal(techVehicles[0].color, "Abu-abu");
    assert.equal("phone" in techVehicles[0], false);
    assert.equal("email" in techVehicles[0], false);
    assert.equal("customer_phone" in techVehicles[0], false);
    assert.equal("customer_email" in techVehicles[0], false);
    assert.equal("customer_name" in techVehicles[0], false);

    const staffVehicles = listVehicles(db, staff, { q: "7777" });
    assert.equal(staffVehicles.length, 1);
    assert.equal(staffVehicles[0].customer_name, "Rahasia Klien");
    assert.equal(staffVehicles[0].customer_phone, "0819-8888-7777");
  } finally {
    db.close();
  }
});

test("verifyBackupFile rejects v2 backups missing CRM/booking tables", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-v2-backup-"));
  const dbPath = path.join(dir, "properworks.sqlite");
  const db = openDatabase({ dbPath, seed: true });
  try {
    const { owner } = getSeededActors(db);
    const created = await createBackup(db, dbPath, owner);
    const backupFile = path.join(dir, "backups", created.filename);
    verifyBackupFile(backupFile);

    const tamper = new DatabaseSync(backupFile);
    tamper.exec("DROP TABLE booking_contact_logs;");
    tamper.close();

    assert.throws(
      () => verifyBackupFile(backupFile),
      (err) => err.statusCode === 400 && err.code === "INVALID_BACKUP",
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("createGuestBooking persists pending request with PW-REQ ref code and rejects past WIB date", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const res = createGuestBooking(
      db,
      {
        name: "Budi Guest",
        phone: "0812-0001-0002",
        email: "budi.guest@example.com",
        contactPreference: "whatsapp",
        serviceName: "Nano Ceramic Coating",
        preferredDate: "2027-01-20",
        preferredTime: "10:00",
        vehicleCount: 1,
        notes: "Innova Zenix hitam",
      },
      { allowPastForTest: false },
    );
    assert.equal(res.status, "pending");
    assert.match(res.referenceCode, /^PW-REQ-\d{8}-[A-F0-9]{4}$/u);
    assert.equal(res.preferredStartAt, "2027-01-20T03:00:00.000Z");

    const row = db
      .prepare("SELECT source, status, customer_id FROM bookings WHERE id = ?")
      .get(res.id);
    assert.equal(row.source, "guest_web");
    assert.equal(row.status, "pending");
    assert.equal(row.customer_id, null);

    assert.throws(
      () =>
        createGuestBooking(db, {
          name: "Masa Lalu",
          phone: "0812-0001-0003",
          email: "past@example.com",
          contactPreference: "whatsapp",
          serviceName: "Premium Wash",
          preferredDate: "2020-01-01",
          preferredTime: "09:00",
          notes: "Tanggal lampau",
        }),
      (err) => err.statusCode === 400 && err.code === "PAST_BOOKING_DATE",
    );
  } finally {
    db.close();
  }
});

test("recordBookingContact logs WA attempt without auto-confirming booking (D16)", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const guest = createGuestBooking(db, {
      name: "Sari Guest",
      phone: "0813-4444-5555",
      email: "sari@example.com",
      contactPreference: "whatsapp",
      serviceName: "Detailing",
      preferredDate: "2027-01-21",
      preferredTime: "11:00",
      notes: "CR-V putih",
    });

    const log = recordBookingContact(db, staff, guest.id, {
      channel: "whatsapp",
      outcome: "Menunggu balasan pelanggan",
      notes: "Tawarkan jam 10:00 atau 13:00",
    });
    assert.equal(log.channel, "whatsapp");
    assert.equal(log.actor_user_id, staff.id);

    const detail = getBookingById(db, staff, guest.id);
    assert.equal(detail.booking.status, "pending");
    assert.equal(detail.contactLogs.length, 1);
    assert.match(
      detail.whatsappLink || "",
      /^https:\/\/wa\.me\/6281344445555\?text=/u,
    );
    assert.equal(
      buildWhatsappClickToChatUrl("6281344445555", "Halo Sari"),
      "https://wa.me/6281344445555?text=Halo%20Sari",
    );
  } finally {
    db.close();
  }
});

test("transitionBooking confirms multi-day jobs, rejects invalid range, and enforces optimistic locking", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const guest = createGuestBooking(db, {
      name: "Andi Coating",
      phone: "0814-5555-6666",
      email: "andi@example.com",
      contactPreference: "whatsapp",
      serviceName: "Nano Ceramic Coating",
      preferredDate: "2026-12-30",
      preferredTime: "09:00",
      notes: "Multi-day coating",
    });

    assert.throws(
      () =>
        transitionBooking(db, staff, guest.id, {
          action: "confirm",
          expectedVersion: 1,
          confirmedDate: "2026-12-30",
          confirmedTime: "10:00",
          estimatedEndDate: "2026-12-30",
          estimatedEndTime: "09:00",
        }),
      (err) => err.statusCode === 400 && err.code === "INVALID_TIME_RANGE",
    );

    const confirmed = transitionBooking(db, staff, guest.id, {
      action: "confirm",
      expectedVersion: 1,
      confirmedDate: "2026-12-30",
      confirmedTime: "09:00",
      estimatedEndDate: "2027-01-01",
      estimatedEndTime: "17:00",
      staffNotes: "Bay manual dicek kosong",
    });
    assert.equal(confirmed.status, "confirmed");
    assert.equal(confirmed.version, 2);
    assert.equal(confirmed.confirmed_start_at, "2026-12-30T02:00:00.000Z");
    assert.equal(confirmed.estimated_end_at, "2027-01-01T10:00:00.000Z");

    assert.throws(
      () =>
        transitionBooking(db, staff, guest.id, {
          action: "cancel",
          expectedVersion: 1,
        }),
      (err) => err.statusCode === 409 && err.code === "VERSION_CONFLICT",
    );

    const logs = listAuditLogs(db, { limit: 15 });
    assert.equal(
      logs.some(
        (l) => l.action === "booking.confirm" && l.entity_id === guest.id,
      ),
      true,
    );
  } finally {
    db.close();
  }
});

test("createWalkInBooking enforces RBAC, reuses customer/vehicle, and returns confirmed booking", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);

    assert.throws(
      () =>
        createWalkInBooking(db, technician, {
          customer: { fullName: "Walk In Tech", phone: "0815-1111-2222" },
          vehicle: { plateNumber: "AG 1111 TK", makeModel: "Brio" },
          serviceName: "Premium Wash",
          startDate: "2027-01-22",
          startTime: "09:00",
          estimatedEndDate: "2027-01-22",
          estimatedEndTime: "11:00",
        }),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    const first = createWalkInBooking(db, staff, {
      customer: { fullName: "Tono Walkin", phone: "0815-7777-8888" },
      vehicle: {
        plateNumber: "AG 8888 WI",
        makeModel: "Civic Turbo",
        color: "Merah",
      },
      serviceName: "Premium Wash",
      startDate: "2027-01-22",
      startTime: "09:00",
      estimatedEndDate: "2027-01-22",
      estimatedEndTime: "11:00",
    });
    assert.equal(first.source, "walk_in");
    assert.equal(first.status, "confirmed");
    assert.ok(first.customer_id);
    assert.ok(first.vehicle_id);

    const second = createWalkInBooking(db, staff, {
      customer: {
        fullName: "Nama Tidak Boleh Timpa",
        phone: "+62 815 7777 8888",
      },
      vehicle: { plateNumber: "ag8888wi", makeModel: "Civic Turbo" },
      serviceName: "Detailing",
      startDate: "2027-01-23",
      startTime: "09:00",
      estimatedEndDate: "2027-01-23",
      estimatedEndTime: "17:00",
    });
    assert.equal(second.customer_id, first.customer_id);
    assert.equal(second.vehicle_id, first.vehicle_id);

    const custRow = db
      .prepare("SELECT full_name FROM customers WHERE id = ?")
      .get(first.customer_id);
    assert.equal(custRow.full_name, "Tono Walkin");
  } finally {
    db.close();
  }
});

test("getStaffCalendar returns spanning multi-day jobs with overlapCount and redacts PII for technician", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);

    const multiDay = createWalkInBooking(db, staff, {
      customer: { fullName: "Owner Multi", phone: "0816-2222-3333" },
      vehicle: { plateNumber: "AG 3333 MD", makeModel: "Alphard" },
      serviceName: "Paint Protection Film (PPF)",
      startDate: "2026-12-29",
      startTime: "09:00",
      estimatedEndDate: "2027-01-03",
      estimatedEndTime: "17:00",
    });
    createWalkInBooking(db, staff, {
      customer: { fullName: "Owner Overlap", phone: "0816-4444-5555" },
      vehicle: { plateNumber: "AG 5555 OV", makeModel: "Fortuner" },
      serviceName: "Detailing",
      startDate: "2027-01-01",
      startTime: "10:00",
      estimatedEndDate: "2027-01-01",
      estimatedEndTime: "16:00",
    });

    const guest = createGuestBooking(db, {
      name: "Tamu Rahasia",
      phone: "0817-9999-1111",
      email: "tamu.rahasia@example.com",
      contactPreference: "whatsapp",
      serviceName: "Premium Wash",
      preferredDate: "2027-01-02",
      preferredTime: "09:00",
      notes: "Cek manual",
    });

    const calendar = getStaffCalendar(db, staff, {
      fromDate: "2027-01-01",
      toDate: "2027-01-02",
    });
    assert.equal(calendar.items.length, 3);
    const ppfItem = calendar.items.find((i) => i.id === multiDay.id);
    assert.ok(ppfItem);
    assert.equal(ppfItem.isMultiDay, true);
    assert.equal(ppfItem.overlapCount, 2);

    const techList = listBookings(db, technician);
    assert.equal(
      techList.some((b) => b.id === guest.id),
      false,
      "Technician must not see unconfirmed pending guest requests",
    );
    const techMulti = techList.find((b) => b.id === multiDay.id);
    assert.ok(techMulti);
    assert.equal("guest_phone" in techMulti, false);
    assert.equal("guest_email" in techMulti, false);
    assert.equal("guest_phone_normalized" in techMulti, false);
    assert.equal("guest_notes" in techMulti, false);
    assert.equal("staff_notes" in techMulti, false);
    assert.equal("created_by" in techMulti, false);
    assert.equal("confirmed_by" in techMulti, false);

    assert.throws(
      () => getBookingById(db, technician, guest.id),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    const techDetail = getBookingById(db, technician, multiDay.id);
    assert.equal("guest_phone" in techDetail.booking, false);
    assert.equal("guest_email" in techDetail.booking, false);
    assert.equal("guest_notes" in techDetail.booking, false);
    assert.equal("staff_notes" in techDetail.booking, false);
    assert.equal(techDetail.whatsappLink, null);
    assert.deepEqual(techDetail.contactLogs, []);

    const techCal = getStaffCalendar(db, technician, {
      fromDate: "2027-01-01",
      toDate: "2027-01-02",
    });
    assert.equal(techCal.items.length, 2);
    for (const item of techCal.items) {
      assert.equal("guest_phone" in item, false);
      assert.equal("guest_email" in item, false);
      assert.equal("customer_phone" in item, false);
      assert.equal("guest_notes" in item, false);
      assert.equal("staff_notes" in item, false);
      assert.notEqual(item.status, "pending");
    }
  } finally {
    db.close();
  }
});

test("HTTP E2E public booking persists pending request and exposes staff CRM/booking/calendar APIs", async () => {
  assert.equal(
    existsSync(path.join(distDir, "index.html")),
    true,
    "dist/index.html must exist for HTTP E2E test",
  );
  resetRateLimiter();
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "pw-phase2-http-"));
  const dbPath = path.join(tempDir, "properworks.sqlite");
  const osCtx = createOsContext({ dbPath, rootDir: distDir, seed: true });
  const handler = createRequestHandler(distDir, { osContext: osCtx });
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end("Internal Server Error");
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const bookingDate = futureWibDate(5);
  const calFrom = futureWibDate(4);
  const calTo = futureWibDate(8);

  try {
    // 1. Public guest submission persists pending request with referenceCode
    const form = new FormData();
    form.set("name", "Hendra Guest");
    form.set("email", "hendra@example.com");
    form.set("phone", "0812-3333-4444");
    form.set("contact_preference", "whatsapp");
    form.set("rental_space", "Nano Ceramic Coating");
    form.set("event_date", bookingDate);
    form.set("preferred_time", "10:00");
    form.set("guest_count", "1");
    form.set("event_desc", "BMW 320i hitam");
    form.set("secret_field", "");

    const guestRes = await fetch(`${baseUrl}/api/space-rental-form/`, {
      method: "POST",
      body: form,
    });
    assert.equal(guestRes.status, 200);
    const guestJson = await guestRes.json();
    assert.match(guestJson.referenceCode || "", /^PW-REQ-\d{8}-[A-F0-9]{4}$/u);
    assert.match(guestJson.message?.messageBody || "", /belum dikonfirmasi/iu);
    assert.match(guestJson.message?.messageBody || "", /pending/iu);

    // 2. Unauthenticated request blocked
    const unauthRes = await fetch(`${baseUrl}/api/os/bookings`);
    assert.equal(unauthRes.status, 401);
    await unauthRes.text();

    // 3. Staff sees pending booking by referenceCode
    const staffCookie = await loginCookie(baseUrl, "staff@properworks.local");
    const techCookie = await loginCookie(baseUrl, "tech@properworks.local");

    const pendingRes = await fetch(
      `${baseUrl}/api/os/bookings?status=pending`,
      {
        headers: { Cookie: staffCookie },
      },
    );
    assert.equal(pendingRes.status, 200);
    const pendingJson = await pendingRes.json();
    const booking = pendingJson.bookings.find(
      (b) => b.reference_code === guestJson.referenceCode,
    );
    assert.ok(booking, "Guest booking must appear in staff pending queue");

    // 4. Staff creates customer + vehicle, logs WA contact, and confirms booking
    const custRes = await fetch(`${baseUrl}/api/os/customers`, {
      method: "POST",
      headers: {
        Cookie: staffCookie,
        "Content-Type": "application/json",
        "X-Requested-With": "ProperworksOS",
      },
      body: JSON.stringify({
        fullName: "Hendra Wijaya",
        phone: "0812-3333-4444",
        email: "hendra@example.com",
      }),
    });
    assert.equal(custRes.status, 201);
    const { customer } = await custRes.json();

    const vehRes = await fetch(
      `${baseUrl}/api/os/customers/${encodeURIComponent(customer.id)}/vehicles`,
      {
        method: "POST",
        headers: {
          Cookie: staffCookie,
          "Content-Type": "application/json",
          "X-Requested-With": "ProperworksOS",
        },
        body: JSON.stringify({
          plateNumber: "AG 320 BW",
          makeModel: "BMW 320i",
          color: "Hitam",
        }),
      },
    );
    assert.equal(vehRes.status, 201);
    const { vehicle } = await vehRes.json();

    const contactRes = await fetch(
      `${baseUrl}/api/os/bookings/${encodeURIComponent(booking.id)}/contacts`,
      {
        method: "POST",
        headers: {
          Cookie: staffCookie,
          "Content-Type": "application/json",
          "X-Requested-With": "ProperworksOS",
        },
        body: JSON.stringify({
          channel: "whatsapp",
          outcome: "Setuju jadwal jam 10:00 WIB",
          notes: "Konfirmasi manual selesai",
        }),
      },
    );
    assert.equal(contactRes.status, 201);
    await contactRes.json();

    const confirmRes = await fetch(
      `${baseUrl}/api/os/bookings/${encodeURIComponent(booking.id)}/transition`,
      {
        method: "POST",
        headers: {
          Cookie: staffCookie,
          "Content-Type": "application/json",
          "X-Requested-With": "ProperworksOS",
        },
        body: JSON.stringify({
          action: "confirm",
          expectedVersion: 1,
          confirmedDate: bookingDate,
          confirmedTime: "10:00",
          estimatedEndDate: futureWibDate(6),
          estimatedEndTime: "17:00",
          customerId: customer.id,
          vehicleId: vehicle.id,
        }),
      },
    );
    assert.equal(confirmRes.status, 200);
    const confirmJson = await confirmRes.json();
    assert.equal(confirmJson.booking.status, "confirmed");
    assert.equal(confirmJson.booking.version, 2);

    // 5. Staff sees confirmed multi-day booking on calendar
    const calRes = await fetch(
      `${baseUrl}/api/os/calendar?from=${calFrom}&to=${calTo}`,
      { headers: { Cookie: staffCookie } },
    );
    assert.equal(calRes.status, 200);
    const calJson = await calRes.json();
    assert.equal(
      calJson.items.some((i) => i.id === booking.id && i.isMultiDay === true),
      true,
    );

    // 6. Staff creates walk-in booking
    const walkInRes = await fetch(`${baseUrl}/api/os/bookings/walk-in`, {
      method: "POST",
      headers: {
        Cookie: staffCookie,
        "Content-Type": "application/json",
        "X-Requested-With": "ProperworksOS",
      },
      body: JSON.stringify({
        customer: { fullName: "Walk In Tamu", phone: "0821-7777-6666" },
        vehicle: { plateNumber: "AG 7766 WI", makeModel: "Mazda CX-5" },
        serviceName: "Premium Wash",
        startDate: bookingDate,
        startTime: "13:00",
        estimatedEndDate: bookingDate,
        estimatedEndTime: "15:00",
      }),
    });
    assert.equal(walkInRes.status, 201);
    const walkInJson = await walkInRes.json();
    assert.equal(walkInJson.booking.source, "walk_in");

    // 7. Technician blocked from customers (403) and receives redacted bookings/vehicles
    const techCustRes = await fetch(`${baseUrl}/api/os/customers`, {
      headers: { Cookie: techCookie },
    });
    assert.equal(techCustRes.status, 403);
    await techCustRes.text();

    const techBookingsRes = await fetch(`${baseUrl}/api/os/bookings`, {
      headers: { Cookie: techCookie },
    });
    assert.equal(techBookingsRes.status, 200);
    const techBookingsJson = await techBookingsRes.json();
    for (const row of techBookingsJson.bookings) {
      assert.equal("guest_phone" in row, false);
      assert.equal("guest_email" in row, false);
      assert.equal("customer_phone" in row, false);
    }

    const techVehRes = await fetch(`${baseUrl}/api/os/vehicles`, {
      headers: { Cookie: techCookie },
    });
    assert.equal(techVehRes.status, 200);
    const techVehJson = await techVehRes.json();
    assert.ok(techVehJson.vehicles.length >= 2);
    for (const v of techVehJson.vehicles) {
      assert.equal("customer_phone" in v, false);
      assert.equal("phone" in v, false);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    osCtx.close();
    rmSync(tempDir, { recursive: true, force: true });
    resetRateLimiter();
  }
});

test("Review Fix #1: transitionBooking prevents cross-customer vehicle linkage and supports explicit unlink", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const custA = createCustomer(db, staff, {
      fullName: "Customer A",
      phone: "0812-1000-0001",
    });
    const custB = createCustomer(db, staff, {
      fullName: "Customer B",
      phone: "0812-1000-0002",
    });
    const vehA = addVehicle(db, staff, custA.id, {
      plateNumber: "AG 1111 AA",
      makeModel: "Civic",
    });

    const booking = createWalkInBooking(db, staff, {
      customerId: custA.id,
      vehicleId: vehA.id,
      serviceName: "Premium Wash",
      startDate: "2027-02-01",
      startTime: "09:00",
      estimatedEndDate: "2027-02-01",
      estimatedEndTime: "11:00",
    });

    // Reassigning customerId alone while existing vehicleId belongs to Customer A MUST fail
    assert.throws(
      () =>
        transitionBooking(db, staff, booking.id, {
          action: "reschedule",
          expectedVersion: booking.version,
          customerId: custB.id,
          confirmedDate: "2027-02-02",
          confirmedTime: "09:00",
          estimatedEndDate: "2027-02-02",
          estimatedEndTime: "11:00",
        }),
      (err) =>
        err.statusCode === 400 && err.code === "VEHICLE_CUSTOMER_MISMATCH",
    );

    // Explicit null unlinks vehicle cleanly when changing customer
    const reassigned = transitionBooking(db, staff, booking.id, {
      action: "reschedule",
      expectedVersion: booking.version,
      customerId: custB.id,
      vehicleId: null,
      confirmedDate: "2027-02-02",
      confirmedTime: "09:00",
      estimatedEndDate: "2027-02-02",
      estimatedEndTime: "11:00",
    });
    assert.equal(reassigned.customer_id, custB.id);
    assert.equal(reassigned.vehicle_id, null);
  } finally {
    db.close();
  }
});

test("Review Fix #2: concurrent same-action confirm returns VERSION_CONFLICT instead of INVALID_STATUS_TRANSITION", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const guest = createGuestBooking(db, {
      name: "Race Guest",
      phone: "0812-2000-0001",
      email: "race@example.com",
      contactPreference: "whatsapp",
      serviceName: "Detailing",
      preferredDate: "2027-02-03",
      preferredTime: "10:00",
      notes: "Concurrent confirm test",
    });

    const first = transitionBooking(db, staff, guest.id, {
      action: "confirm",
      expectedVersion: 1,
      confirmedDate: "2027-02-03",
      confirmedTime: "10:00",
      estimatedEndDate: "2027-02-03",
      estimatedEndTime: "16:00",
    });
    assert.equal(first.version, 2);

    assert.throws(
      () =>
        transitionBooking(db, staff, guest.id, {
          action: "confirm",
          expectedVersion: 1,
          confirmedDate: "2027-02-03",
          confirmedTime: "11:00",
          estimatedEndDate: "2027-02-03",
          estimatedEndTime: "17:00",
        }),
      (err) => err.statusCode === 409 && err.code === "VERSION_CONFLICT",
    );
  } finally {
    db.close();
  }
});

test("Review Fix #4: normalizePhoneId canonicalizes +620, 0062, and bare 8xx Indonesian numbers", () => {
  assert.equal(normalizePhoneId("+62 0812-3456-7890"), "6281234567890");
  assert.equal(normalizePhoneId("+62(0)812-3456-7890"), "6281234567890");
  assert.equal(normalizePhoneId("62081234567890"), "6281234567890");
  assert.equal(normalizePhoneId("0062 812 3456 7890"), "6281234567890");
  assert.equal(normalizePhoneId("812-3456-7890"), "6281234567890");
});

test("Review Fix #5: guest PPF alias matches PW-PPF seeded service (48h default duration)", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const guest = createGuestBooking(db, {
      name: "PPF Guest",
      phone: "0812-5000-0001",
      email: "ppf@example.com",
      contactPreference: "whatsapp",
      serviceName: "PPF",
      preferredDate: "2027-02-10",
      preferredTime: "09:00",
      notes: "Full body PPF",
    });

    const row = db
      .prepare("SELECT service_id FROM bookings WHERE id = ?")
      .get(guest.id);
    assert.ok(
      row.service_id,
      "PPF alias must resolve to seeded PW-PPF service",
    );

    const confirmed = transitionBooking(db, staff, guest.id, {
      action: "confirm",
      expectedVersion: 1,
      confirmedDate: "2027-02-10",
      confirmedTime: "09:00",
    });
    assert.equal(
      Date.parse(confirmed.estimated_end_at) -
        Date.parse(confirmed.confirmed_start_at),
      2880 * 60_000,
    );
  } finally {
    db.close();
  }
});

test("Review Fix #6: createGuestBooking rejects same-day past WIB time", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const todayWib = toWibDateString(new Date().toISOString());
    const pastIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const pastDateWib = toWibDateString(pastIso);
    const pastTimeFormatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const rawTime = pastTimeFormatter.format(new Date(pastIso));
    const pastTime = rawTime.startsWith("24:")
      ? `00:${rawTime.slice(3)}`
      : rawTime;

    if (pastDateWib === todayWib) {
      assert.throws(
        () =>
          createGuestBooking(db, {
            name: "Telat Jam",
            phone: "0812-6000-0001",
            email: "late@example.com",
            contactPreference: "whatsapp",
            serviceName: "Premium Wash",
            preferredDate: todayWib,
            preferredTime: pastTime,
            notes: "Jam lampau hari ini",
          }),
        (err) => err.statusCode === 400 && err.code === "PAST_BOOKING_DATE",
      );
    }
  } finally {
    db.close();
  }
});

test("Review Fix #7: listBookings filters date window in SQL before LIMIT 300", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const insert = db.prepare(`
      INSERT INTO bookings (
        id, reference_code, source, status, service_name,
        vehicle_count, guest_notes, preferred_start_at, confirmed_start_at,
        estimated_end_at, staff_notes, version, created_at, updated_at
      )
      VALUES (?, ?, 'guest_web', 'confirmed', 'Premium Wash', 1, '', ?, ?, ?, '', 1, ?, ?)
    `);
    for (let i = 0; i < 305; i += 1) {
      const startIso = new Date(
        Date.parse("2027-01-01T02:00:00.000Z") + i * 3_600_000,
      ).toISOString();
      const endIso = new Date(Date.parse(startIso) + 3_600_000).toISOString();
      insert.run(
        `bulk-${i}`,
        `PW-BULK-${String(i).padStart(4, "0")}`,
        startIso,
        startIso,
        endIso,
        startIso,
        startIso,
      );
    }

    const lateBooking = createGuestBooking(db, {
      name: "Target Juni",
      phone: "0812-7000-0001",
      email: "juni@example.com",
      contactPreference: "whatsapp",
      serviceName: "Detailing",
      preferredDate: "2027-06-03",
      preferredTime: "10:00",
      notes: "Harus muncul meski >300 booking sebelumnya",
    });

    const found = listBookings(db, staff, {
      fromDate: "2027-06-01",
      toDate: "2027-06-07",
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].id, lateBooking.id);
  } finally {
    db.close();
  }
});

test("Review Fix #8: createWalkInBooking requires confirmation when phone matches a different customer name", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const first = createWalkInBooking(db, staff, {
      customer: { fullName: "Tono Asli", phone: "0812-8000-0001" },
      vehicle: { plateNumber: "AG 8001 AA", makeModel: "Innova" },
      serviceName: "Premium Wash",
      startDate: "2027-02-12",
      startTime: "09:00",
      estimatedEndDate: "2027-02-12",
      estimatedEndTime: "11:00",
    });

    assert.throws(
      () =>
        createWalkInBooking(db, staff, {
          customer: { fullName: "Siti Rahma", phone: "+62 812 8000 0001" },
          vehicle: { plateNumber: "AG 8002 BB", makeModel: "Brio" },
          serviceName: "Detailing",
          startDate: "2027-02-13",
          startTime: "09:00",
          estimatedEndDate: "2027-02-13",
          estimatedEndTime: "16:00",
        }),
      (err) =>
        err.statusCode === 409 && err.code === "PHONE_EXISTS_CONFIRM_REUSE",
    );

    const confirmedReuse = createWalkInBooking(db, staff, {
      customer: { fullName: "Siti Rahma", phone: "+62 812 8000 0001" },
      vehicle: { plateNumber: "AG 8002 BB", makeModel: "Brio" },
      confirmReuseCustomer: true,
      serviceName: "Detailing",
      startDate: "2027-02-13",
      startTime: "09:00",
      estimatedEndDate: "2027-02-13",
      estimatedEndTime: "16:00",
    });
    assert.equal(confirmedReuse.customer_id, first.customer_id);
    const cust = db
      .prepare("SELECT full_name FROM customers WHERE id = ?")
      .get(first.customer_id);
    assert.equal(cust.full_name, "Tono Asli");
  } finally {
    db.close();
  }
});

test("Review Fix #10: stateless handleFormPost fallback validates Phase 2 booking fields", async () => {
  const { handleFormPost } = await import("../src/server-app.mjs");
  resetRateLimiter();
  async function callFallback(body) {
    let statusCode = 0;
    let raw = "";
    const res = {
      writeHead(code) {
        statusCode = code;
      },
      end(chunk = "") {
        raw += String(chunk);
      },
    };
    await handleFormPost(
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      },
      res,
      "/api/space-rental-form",
    );
    return { statusCode, json: JSON.parse(raw) };
  }

  const badPhone = await callFallback({
    name: "Fallback Test",
    email: "fb@example.com",
    phone: "123",
    contact_preference: "whatsapp",
    rental_space: "Detailing",
    event_date: futureWibDate(5),
    preferred_time: "10:00",
    guest_count: "1",
    event_desc: "Test",
    secret_field: "",
  });
  assert.equal(badPhone.statusCode, 400);

  const pastDate = await callFallback({
    name: "Fallback Test",
    email: "fb@example.com",
    phone: "0812-9000-0001",
    contact_preference: "whatsapp",
    rental_space: "Detailing",
    event_date: "2020-01-01",
    preferred_time: "10:00",
    guest_count: "1",
    event_desc: "Test",
    secret_field: "",
  });
  assert.equal(pastDate.statusCode, 400);
});
