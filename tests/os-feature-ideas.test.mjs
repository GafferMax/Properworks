/**
 * Feature ideas 1-7 (docs/FEATURE-IDEAS.md).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildConsultationMessage,
  buildReservationMessage,
  shouldOfferChatFallback,
} from "../src/components/islands/chat-fallback.ts";
import {
  parseInitialView,
  resolveView,
} from "../src/components/overview/access.ts";
import {
  safeWhatsappUrl,
  toBookingPrefill,
} from "../src/components/overview/agent-draft.ts";
import { isWorkOrderOverdue } from "../src/components/overview/analytics.ts";
import { OsApiError } from "../src/components/overview/api-client.ts";
import {
  loadConfirmedBookings,
  loadInvoicesAll,
  loadWorkOrdersAll,
  matchesBookingSearch,
  parseBookingStart,
} from "../src/components/overview/bookings.ts";
import {
  defaultPaymentAmount,
  isPaymentFormDirty,
  isWorkOrderFormDirty,
  withContactLogged,
  workOrderFormFrom,
} from "../src/components/overview/detail-forms.ts";
import { excludedFollowupText } from "../src/components/overview/labels.ts";
import { logisticsLabels } from "../src/components/overview/logistics.ts";
import {
  startPendingPoll,
  titleWithCount,
} from "../src/components/overview/pending-poll.ts";
import { loginErrorText, signOut } from "../src/components/overview/session.ts";
import { executeAgentTool } from "../src/os/agent-tools.mjs";
import { listAuditLogs } from "../src/os/audit.mjs";
import {
  changeOwnPassword,
  createUser,
  loginWithPassword,
  setUserActive,
} from "../src/os/auth.mjs";
import { createBackup, verifyBackupFile } from "../src/os/backup.mjs";
import {
  createGuestBooking,
  getBookingById,
  recordBookingContact,
  transitionBooking,
} from "../src/os/bookings.mjs";
import {
  createFirstOwner,
  resetOwnerPassword,
} from "../src/os/create-owner.mjs";
import {
  addVehicle,
  createCustomer,
  updateCustomerConsent,
} from "../src/os/customers.mjs";
import { getDashboardSummary } from "../src/os/dashboard.mjs";
import { openDatabase } from "../src/os/db.mjs";
import {
  FOLLOWUP_WAIT_DAYS,
  RECONTACT_WAIT_DAYS,
  listCustomerContacts,
  listFollowupCandidates,
  recordCustomerContact,
} from "../src/os/followups.mjs";
import { finalizeInvoice, getInvoiceDetail } from "../src/os/invoices.mjs";
import { createKnowledge, updateKnowledge } from "../src/os/knowledge.mjs";
import { getRolePermissions } from "../src/os/rbac.mjs";
import { createOsContext } from "../src/os/router.mjs";
import { MIGRATIONS } from "../src/os/schema.mjs";
import { renderServiceRecordHtml } from "../src/os/service-record.mjs";
import { updateService } from "../src/os/services.mjs";
import { parseWibLocalToIso, toWibDateString } from "../src/os/time.mjs";
import {
  checkInWorkOrder,
  getWorkOrderById,
  listWorkOrders,
} from "../src/os/work-orders.mjs";
import { createRequestHandler } from "../src/server-app.mjs";

const capsuleDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const DEMO_PASSWORD = "ProperworksDemo2026!";
const NEW_PASSWORD = "KataSandiBaru-2027";

function getActors(db) {
  const actors = {};
  for (const row of db
    .prepare("SELECT id, email, name, role, active FROM users")
    .all()) {
    actors[row.role] = { ...row, active: row.active === 1 };
  }
  return actors;
}

function serviceByCode(db, code) {
  return db.prepare("SELECT * FROM services WHERE code = ?").get(code);
}

let walkInNumber = 0;
function walkIn(db, actor, overrides = {}) {
  walkInNumber += 1;
  const suffix = String(walkInNumber).padStart(4, "0");
  const customer = createCustomer(db, actor, {
    fullName: `Pelanggan Uji ${suffix}`,
    phone: `0812-0000-${suffix}`,
  });
  const vehicle = addVehicle(db, actor, customer.id, {
    plateNumber: `AG ${suffix} UJ`,
    makeModel: "Sedan Uji",
  });
  return checkInWorkOrder(db, actor, {
    customerId: customer.id,
    vehicleId: vehicle.id,
    serviceId: serviceByCode(db, "PW-WASH").id,
    ...overrides,
  });
}

async function withServer(run) {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "pw-ideas-"));
  const rootDir = path.join(capsuleDir, "dist");
  const osContext = createOsContext({
    dbPath: path.join(tempDir, "os.sqlite"),
    rootDir,
    seed: true,
  });
  const server = http.createServer(
    createRequestHandler(rootDir, { osContext }),
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function call(method, pathname, { cookie, body } = {}) {
    const res = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "ProperworksOS",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const isJson = (res.headers.get("content-type") ?? "").includes("json");
    return {
      res,
      status: res.status,
      text,
      json: isJson ? JSON.parse(text) : null,
    };
  }
  async function login(email, password = DEMO_PASSWORD) {
    const { res } = await call("POST", "/api/os/auth/login", {
      body: { email, password },
    });
    assert.equal(res.status, 200, `login ${email}`);
    return res.headers.get("set-cookie").split(";")[0];
  }

  try {
    await run({ call, login, db: osContext.getDb() });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    osContext.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
}

test("chat fallback is offered only when the server could not save", () => {
  for (const status of [500, 502, 503]) {
    assert.equal(shouldOfferChatFallback(status), true, String(status));
  }
  for (const status of [200, 201, 400, 413, 429]) {
    assert.equal(shouldOfferChatFallback(status), false, String(status));
  }
});

test("reservation message carries what the visitor typed, never the honeypot", () => {
  const message = buildReservationMessage({
    name: "  Pengunjung Uji 🚗 ",
    email: "uji@example.invalid",
    phone: "",
    contact_preference: "whatsapp",
    rental_space: "Detailing",
    event_date: "2027-01-05",
    preferred_time: "",
    guest_count: "1",
    event_desc: "Sedan hitam\r\n\r\nada baret halus",
    pickup_requested: "1",
    pickup_notes: "Dekat alun-alun",
    secret_field: "bot-value",
  });
  assert.equal(
    message,
    [
      "Halo Properworks Kediri, saya ingin mengajukan reservasi.",
      "Nama: Pengunjung Uji 🚗",
      "Email: uji@example.invalid",
      "Kontak pilihan: WhatsApp",
      "Layanan: Detailing",
      "Tanggal: 2027-01-05",
      "Jumlah kendaraan: 1",
      "Mobil & catatan: Sedan hitam ada baret halus",
      "Minta dijemput: Ya",
      "Catatan jemput/antar: Dekat alun-alun",
    ].join("\n"),
  );
  assert.doesNotMatch(message, /bot-value|diterima|tersimpan/iu);
});

test("consultation message skips empty fields and unknown keys", () => {
  assert.equal(
    buildConsultationMessage({
      name: "Pengunjung Uji",
      email: " ",
      membership_tier: "Premium Wash",
      secret_field: "bot-value",
      unexpected: "x",
    }),
    [
      "Halo Properworks Kediri, saya ingin berkonsultasi.",
      "Nama: Pengunjung Uji",
      "Minat layanan: Premium Wash",
    ].join("\n"),
  );
});

test("first owner is created once, with unpriced services and no demo accounts", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: false });
  const input = {
    email: " Pemilik@Example.invalid ",
    name: "Pemilik Uji",
    password: NEW_PASSWORD,
  };
  assert.throws(() => createFirstOwner(db, { ...input, password: "pendek" }), {
    code: "WEAK_PASSWORD",
  });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 0);

  const created = createFirstOwner(db, input);
  assert.equal(created.user.role, "owner");
  assert.equal(created.servicesCreated, 4);
  assert.deepEqual(
    db
      .prepare(
        "SELECT code, estimated_price_idr AS price, price_verified AS verified FROM services ORDER BY code",
      )
      .all()
      .map((row) => ({ ...row })),
    ["PW-COAT", "PW-DETAIL", "PW-PPF", "PW-WASH"].map((code) => ({
      code,
      price: 0,
      verified: 0,
    })),
  );
  assert.equal(
    loginWithPassword(db, "pemilik@example.invalid", NEW_PASSWORD).user.role,
    "owner",
  );
  assert.throws(
    () => createFirstOwner(db, { ...input, email: "lain@example.invalid" }),
    { code: "OWNER_EXISTS", statusCode: 409 },
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 1);
  assert.doesNotMatch(
    JSON.stringify(listAuditLogs(db, { limit: 50 })),
    new RegExp(NEW_PASSWORD, "u"),
  );
  db.close();
});

test("create-owner command works in production mode and never prints the password", () => {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "pw-owner-"));
  const run = () =>
    spawnSync(
      process.execPath,
      [path.join(capsuleDir, "src", "os", "create-owner.mjs")],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          NODE_ENV: "production",
          PW_DATA_DIR: dataDir,
          PW_DB_PATH: "",
          PW_OWNER_EMAIL: "pemilik@example.invalid",
          PW_OWNER_NAME: "Pemilik Uji",
          PW_OWNER_PASSWORD: NEW_PASSWORD,
        },
      },
    );
  try {
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /pemilik@example\.invalid/u);
    const second = run();
    assert.equal(second.status, 1);
    assert.match(second.stderr, /sudah ada akun/iu);
    for (const output of [first, second]) {
      assert.ok(!`${output.stdout}${output.stderr}`.includes(NEW_PASSWORD));
    }
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("changing your own password checks the old one and ends other sessions", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const current = loginWithPassword(db, staff.email, DEMO_PASSWORD);
  loginWithPassword(db, staff.email, DEMO_PASSWORD);
  const change = (currentPassword, newPassword) =>
    changeOwnPassword(db, staff, {
      currentPassword,
      newPassword,
      sessionToken: current.token,
    });

  assert.throws(() => change("salah-sekali", NEW_PASSWORD), {
    code: "INVALID_CURRENT_PASSWORD",
    statusCode: 403,
  });
  assert.throws(() => change(DEMO_PASSWORD, "pendek"), {
    code: "WEAK_PASSWORD",
  });
  assert.throws(() => change(DEMO_PASSWORD, DEMO_PASSWORD), {
    code: "SAME_PASSWORD",
  });
  assert.equal(
    loginWithPassword(db, staff.email, DEMO_PASSWORD).user.id,
    staff.id,
  );

  assert.deepEqual(change(DEMO_PASSWORD, NEW_PASSWORD), { endedSessions: 2 });
  assert.throws(() => loginWithPassword(db, staff.email, DEMO_PASSWORD), {
    statusCode: 401,
  });
  assert.ok(loginWithPassword(db, staff.email, NEW_PASSWORD).token);
  const actions = listAuditLogs(db, { limit: 50 }).map((log) => log.action);
  assert.ok(actions.includes("user.password_change"));
  assert.ok(actions.includes("user.password_change_failed"));
  db.close();
});

test("password route keeps the session on a typo and limits guesses", async () => {
  await withServer(async ({ call, login }) => {
    const cookie = await login("tech@properworks.local");
    const other = await login("tech@properworks.local");
    const attempt = (currentPassword, newPassword = NEW_PASSWORD) =>
      call("POST", "/api/os/auth/password", {
        cookie,
        body: { currentPassword, newPassword },
      });
    assert.equal((await call("POST", "/api/os/auth/password", {})).status, 401);

    const typo = await attempt("salah-sekali");
    assert.equal(typo.status, 403);
    assert.equal(typo.json.error.code, "INVALID_CURRENT_PASSWORD");
    assert.equal(
      (await call("GET", "/api/os/auth/me", { cookie })).status,
      200,
    );

    assert.equal((await attempt(DEMO_PASSWORD)).status, 200);
    assert.equal(
      (await call("GET", "/api/os/auth/me", { cookie })).status,
      200,
    );
    assert.equal(
      (await call("GET", "/api/os/auth/me", { cookie: other })).status,
      401,
    );

    let limited = null;
    for (let i = 0; i < 12 && !limited; i += 1) {
      const result = await attempt("salah-sekali");
      if (result.status === 429) limited = result;
    }
    assert.ok(limited, "guessing must be rate limited");
    assert.ok(Number(limited.res.headers.get("retry-after")) > 0);
  });
});

test("the owner sets a new password for someone who forgot theirs", async () => {
  await withServer(async ({ call, login, db }) => {
    const { owner, staff, technician } = getActors(db);
    const ownerCookie = await login(owner.email);
    const staffCookie = await login(staff.email);
    const reset = (id, cookie, newPassword = NEW_PASSWORD) =>
      call("POST", `/api/os/users/${id}/password`, {
        cookie,
        body: { newPassword },
      });

    assert.equal((await reset(staff.id)).status, 401);
    assert.equal((await reset(technician.id, staffCookie)).status, 403);
    assert.equal((await reset("tidak-ada", ownerCookie)).status, 404);
    const weak = await reset(staff.id, ownerCookie, "pendek");
    assert.equal(weak.status, 400);
    assert.equal(weak.json.error.code, "WEAK_PASSWORD");
    // Nothing refused so far may have touched the account.
    assert.equal(
      (await call("GET", "/api/os/auth/me", { cookie: staffCookie })).status,
      200,
    );

    const done = await reset(staff.id, ownerCookie);
    assert.equal(done.status, 200);
    assert.equal(done.json.endedSessions, 1);
    assert.equal(
      (await call("GET", "/api/os/auth/me", { cookie: staffCookie })).status,
      401,
    );
    assert.throws(() => loginWithPassword(db, staff.email, DEMO_PASSWORD), {
      statusCode: 401,
    });
    assert.equal(
      loginWithPassword(db, staff.email, NEW_PASSWORD).user.id,
      staff.id,
    );

    const logs = listAuditLogs(db, { limit: 50 });
    const entry = logs.find((log) => log.action === "user.password_reset");
    assert.equal(entry.actor_user_id, owner.id);
    assert.equal(entry.entity_id, staff.id);
    assert.ok(!JSON.stringify(logs).includes(NEW_PASSWORD));
  });
});

test("an owner session cannot reset its own password without the current one", async () => {
  await withServer(async ({ call, login, db }) => {
    const { owner } = getActors(db);
    const cookie = await login(owner.email);
    const result = await call("POST", `/api/os/users/${owner.id}/password`, {
      cookie,
      body: { newPassword: NEW_PASSWORD },
    });
    assert.equal(result.status, 400);
    assert.equal(result.json.error.code, "SELF_RESET_FORBIDDEN");
    assert.ok(loginWithPassword(db, owner.email, DEMO_PASSWORD).token);
  });
});

test("server recovery resets only an active owner account", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner, staff } = getActors(db);
  const second = createUser(db, owner, {
    email: "owner2@example.invalid",
    name: "Owner Kedua",
    role: "owner",
    password: DEMO_PASSWORD,
  });
  setUserActive(db, owner, second.id, false);
  const reset = (email, password = NEW_PASSWORD) =>
    resetOwnerPassword(db, { email, password });

  for (const email of [staff.email, second.email, "x@example.invalid"]) {
    assert.throws(() => reset(email), { code: "OWNER_NOT_FOUND" }, email);
  }
  assert.throws(() => reset(owner.email, "pendek"), { code: "WEAK_PASSWORD" });
  assert.ok(loginWithPassword(db, owner.email, DEMO_PASSWORD).token);

  assert.equal(reset(` ${owner.email.toUpperCase()} `).endedSessions, 1);
  assert.equal(
    loginWithPassword(db, owner.email, NEW_PASSWORD).user.id,
    owner.id,
  );
  const entry = listAuditLogs(db, { limit: 50 }).find(
    (log) => log.action === "user.password_reset",
  );
  assert.equal(entry.actor_role, "system");
  assert.equal(entry.entity_id, owner.id);
  db.close();
});

test("create-owner --reset recovers a forgotten owner password without a name", () => {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "pw-reset-"));
  const run = (password, args = [], name = "") =>
    spawnSync(
      process.execPath,
      [path.join(capsuleDir, "src", "os", "create-owner.mjs"), ...args],
      {
        encoding: "utf8",
        input: "",
        env: {
          ...process.env,
          NODE_ENV: "production",
          PW_DATA_DIR: dataDir,
          PW_DB_PATH: "",
          PW_OWNER_EMAIL: "pemilik@example.invalid",
          PW_OWNER_NAME: name,
          PW_OWNER_PASSWORD: password,
        },
      },
    );
  try {
    assert.equal(run(DEMO_PASSWORD, [], "Pemilik Uji").status, 0);
    const typo = run(NEW_PASSWORD, ["--rest"]);
    assert.equal(typo.status, 1);
    assert.match(typo.stderr, /--reset/u);
    const reset = run(NEW_PASSWORD, ["--reset"]);
    assert.equal(reset.status, 0, reset.stderr);
    assert.match(reset.stdout, /pemilik@example\.invalid/u);
    assert.ok(!`${reset.stdout}${reset.stderr}`.includes(NEW_PASSWORD));

    const db = openDatabase({
      dbPath: path.join(dataDir, "properworks.sqlite"),
      seed: false,
    });
    assert.ok(
      loginWithPassword(db, "pemilik@example.invalid", NEW_PASSWORD).token,
    );
    db.close();
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("the owner command fails loudly when it cannot do its work", () => {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), "pw-reset-"));
  const run = (args, password, { nodeArgs = [], input } = {}) =>
    spawnSync(
      process.execPath,
      [
        ...nodeArgs,
        path.join(capsuleDir, "src", "os", "create-owner.mjs"),
        ...args,
      ],
      {
        encoding: "utf8",
        input: input ?? `${NEW_PASSWORD}\n${NEW_PASSWORD}\n`,
        env: {
          ...process.env,
          PW_DATA_DIR: dataDir,
          PW_DB_PATH: "",
          PW_OWNER_EMAIL: "pemilik@example.invalid",
          PW_OWNER_NAME: "Pemilik Uji",
          PW_OWNER_PASSWORD: password,
        },
      },
    );
  try {
    // A wrong folder must not become a new, empty database.
    const missing = run(["--reset"], NEW_PASSWORD);
    assert.equal(missing.status, 1);
    assert.ok(
      missing.stderr.includes(path.join(dataDir, "properworks.sqlite")),
    );
    assert.deepEqual(readdirSync(dataDir), []);
    // No terminal to ask for the password: never look like a success.
    const first = run([], "");
    assert.equal(first.status, 1);
    assert.match(first.stderr, /PW_OWNER_PASSWORD/u);
    assert.deepEqual(readdirSync(dataDir), []);
    assert.equal(run([], NEW_PASSWORD).status, 0);
    const reset = run(["--reset"], "");
    assert.equal(reset.status, 1);
    assert.match(reset.stderr, /PW_OWNER_PASSWORD/u);
    assert.equal(run(["--reset"], NEW_PASSWORD).status, 0);
    // Closing the prompt before an answer is a cancel, not a success.
    const closed = run(["--reset"], "", {
      nodeArgs: ["--import", "data:text/javascript,process.stdin.isTTY=true"],
      input: "",
    });
    assert.equal(closed.status, 1);
    assert.match(closed.stderr, /Dibatalkan/u);
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("a new service price applies to new jobs only and is audited", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner, staff } = getActors(db);
  const wash = serviceByCode(db, "PW-WASH");
  const total = (job) =>
    getInvoiceDetail(db, owner, job.draftInvoice.id).invoice.total_idr;

  const before = walkIn(db, staff);
  assert.equal(total(before), 250_000);
  const updated = updateService(db, owner, wash.id, {
    priceIdr: 175_000,
    durationMinutes: 90,
    priceVerified: true,
  });
  assert.equal(updated.estimated_price_idr, 175_000);
  assert.equal(updated.default_duration_min, 90);
  assert.equal(updated.price_verified, true);
  assert.equal(total(before), 250_000);
  assert.equal(total(walkIn(db, staff)), 175_000);

  const log = listAuditLogs(db, { limit: 50 }).find(
    (entry) => entry.action === "service.update",
  );
  const { before: old, after } = JSON.parse(log.metadata_json);
  assert.equal(old.priceIdr, 250_000);
  assert.equal(after.priceIdr, 175_000);

  for (const patch of [
    { priceIdr: -1 },
    { priceIdr: 1.5 },
    { priceIdr: "175000" },
    { priceIdr: 1_000_000_001 },
    { durationMinutes: 0 },
    { durationMinutes: 43_201 },
    { active: "ya" },
    { name: "Nama Lain" },
    { code: "PW-X" },
    {},
  ]) {
    assert.throws(
      () => updateService(db, owner, wash.id, patch),
      { statusCode: 400 },
      JSON.stringify(patch),
    );
  }
  assert.throws(() => updateService(db, staff, wash.id, { priceIdr: 1 }), {
    statusCode: 403,
  });
  assert.throws(() => updateService(db, owner, "tidak-ada", { priceIdr: 1 }), {
    statusCode: 404,
  });
  db.close();
});

test("a website request for a switched-off service keeps its duration and price", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner } = getActors(db);
  const service = serviceByCode(db, "PW-WASH");
  updateService(db, owner, service.id, {
    active: false,
    priceIdr: 125_000,
    durationMinutes: 300,
  });
  const { workOrder, draftInvoice } = bookingJob(db, owner);
  assert.equal(workOrder.service_id, service.id);
  assert.equal(draftInvoice.total_idr, 125_000);
  const booking = db
    .prepare("SELECT * FROM bookings WHERE id = ?")
    .get(workOrder.booking_id);
  assert.equal(
    Date.parse(booking.estimated_end_at) -
      Date.parse(booking.confirmed_start_at),
    300 * 60_000,
  );
  db.close();
});

test("service route is owner only", async () => {
  await withServer(async ({ call, login, db }) => {
    const pathname = `/api/os/services/${serviceByCode(db, "PW-PPF").id}`;
    const body = { active: false };
    const staffCookie = await login("staff@properworks.local");
    const ownerCookie = await login("owner@properworks.local");
    assert.equal(
      (await call("PATCH", pathname, { cookie: staffCookie, body })).status,
      403,
    );
    const ok = await call("PATCH", pathname, { cookie: ownerCookie, body });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.service.active, false);
  });
});

const PICKUP_NOTE = "Jl. Uji Coba 12, pagar hijau";

function bookingJob(db, actor, overrides = {}) {
  walkInNumber += 1;
  const suffix = String(walkInNumber).padStart(4, "0");
  const customer = createCustomer(db, actor, {
    fullName: `Pelanggan Booking ${suffix}`,
    phone: `0813-0000-${suffix}`,
  });
  const vehicle = addVehicle(db, actor, customer.id, {
    plateNumber: `AG ${suffix} BK`,
    makeModel: "SUV Uji",
  });
  const day = (ahead) =>
    toWibDateString(new Date(Date.now() + ahead * 86_400_000).toISOString());
  const booking = createGuestBooking(db, {
    name: customer.full_name,
    phone: customer.phone_display,
    email: "booking@example.invalid",
    contactPreference: "whatsapp",
    serviceName: "Premium Wash",
    preferredDate: day(2),
    preferredTime: "10:00",
    vehicleCount: 1,
    notes: "Data sintetis",
    pickupRequested: true,
    deliveryRequested: true,
    pickupNotes: PICKUP_NOTE,
    ...overrides,
  });
  transitionBooking(db, actor, booking.id, {
    action: "confirm",
    expectedVersion: 1,
    customerId: customer.id,
    vehicleId: vehicle.id,
    confirmedDate: day(2),
    confirmedTime: "10:00",
  });
  return checkInWorkOrder(db, actor, {
    bookingId: booking.id,
    arrivalCondition: overrides.arrivalCondition,
  });
}

test("pickup and delivery requests stay visible on the job, notes stay private", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner, staff, technician } = getActors(db);
  const job = bookingJob(db, staff);
  const plain = walkIn(db, staff);
  db.prepare("UPDATE work_orders SET status = 'ready' WHERE id = ?").run(
    job.workOrder.id,
  );

  for (const actor of [owner, staff, technician]) {
    const list = listWorkOrders(db, actor);
    const flags = (id) => {
      const row = list.find((entry) => entry.id === id);
      return [row.pickup_requested, row.delivery_requested];
    };
    assert.deepEqual(flags(job.workOrder.id), [true, true]);
    assert.deepEqual(flags(plain.workOrder.id), [false, false]);
    const summary = getDashboardSummary(db, actor);
    const [ready] = summary.workOrders.readyItems;
    assert.equal(ready.pickup_requested, true);
    assert.equal(ready.delivery_requested, true);
    assert.ok(!JSON.stringify([list, summary]).includes(PICKUP_NOTE));
  }

  const forStaff = getWorkOrderById(db, staff, job.workOrder.id);
  assert.equal(forStaff.workOrder.delivery_requested, true);
  assert.equal(forStaff.pickupNotes, PICKUP_NOTE);
  assert.equal(getWorkOrderById(db, staff, plain.workOrder.id).pickupNotes, "");
  const forTechnician = getWorkOrderById(db, technician, job.workOrder.id);
  assert.equal(forTechnician.workOrder.pickup_requested, true);
  assert.equal(forTechnician.pickupNotes, null);
  assert.ok(!JSON.stringify(forTechnician).includes(PICKUP_NOTE));
  db.close();
});

test("logistics labels disappear once the car has left", () => {
  const job = { pickup_requested: true, delivery_requested: true };
  assert.deepEqual(logisticsLabels({ ...job, status: "ready" }), [
    "Minta dijemput",
    "Minta diantar",
  ]);
  assert.deepEqual(
    logisticsLabels({
      status: "in_progress",
      pickup_requested: false,
      delivery_requested: true,
    }),
    ["Minta diantar"],
  );
  for (const status of ["handed_over", "cancelled"]) {
    assert.deepEqual(logisticsLabels({ ...job, status }), []);
  }
});

test("pending booking count follows new and confirmed requests", async () => {
  await withServer(async ({ call, login, db }) => {
    const pathname = "/api/os/bookings/pending-count";
    const cookie = await login("staff@properworks.local");
    const count = async () => {
      const result = await call("GET", pathname, { cookie });
      assert.equal(result.status, 200);
      return result.json.pendingCount;
    };
    assert.equal((await call("GET", pathname)).status, 401);
    const techCookie = await login("tech@properworks.local");
    assert.equal(
      (await call("GET", pathname, { cookie: techCookie })).status,
      403,
    );

    assert.equal(await count(), 0);
    const booking = createGuestBooking(db, {
      name: "Pengunjung Uji",
      phone: "0812-0000-7777",
      email: "uji@example.invalid",
      contactPreference: "whatsapp",
      serviceName: "Premium Wash",
      preferredDate: "2027-06-01",
      preferredTime: "10:00",
      vehicleCount: 1,
      notes: "Data sintetis",
    });
    assert.equal(await count(), 1);
    const declined = await call(
      "POST",
      `/api/os/bookings/${booking.id}/transition`,
      {
        cookie,
        body: { action: "decline", expectedVersion: 1 },
      },
    );
    assert.equal(declined.status, 200, declined.text);
    assert.equal(await count(), 0);
  });
});

test("pending poll keeps the last count on errors and stops when signed out", async () => {
  const answers = [2, new Error("offline"), 3, null, 9];
  const counts = [];
  let hidden = false;
  let tick = null;
  let fetched = 0;
  const poll = startPendingPoll({
    fetchCount: async () => {
      const answer = answers[fetched];
      fetched += 1;
      if (answer instanceof Error) throw answer;
      return answer;
    },
    onCount: (count) => counts.push(count),
    isHidden: () => hidden,
    schedule: (run) => {
      tick = run;
      return () => {
        tick = null;
      };
    },
  });
  await poll.check();
  assert.deepEqual(counts, [2]);
  await tick();
  assert.deepEqual(counts, [2]);
  hidden = true;
  await tick();
  assert.equal(fetched, 2);
  hidden = false;
  await tick();
  assert.deepEqual(counts, [2, 3]);
  await tick();
  assert.equal(tick, null, "signed out: no more requests");
  await poll.check();
  assert.equal(fetched, 4);
  assert.deepEqual(counts, [2, 3]);
});

test("pending poll reports nothing after stop, even for a request in flight", async () => {
  const counts = [];
  let answer;
  const poll = startPendingPoll({
    fetchCount: () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
    onCount: (count) => counts.push(count),
    isHidden: () => false,
    schedule: () => () => {},
  });
  const pending = poll.check();
  poll.stop();
  answer(5);
  await pending;
  assert.deepEqual(counts, []);
});

test("tab title shows the count once and drops it at zero", () => {
  assert.equal(titleWithCount("Properworks OS", 3), "(3) Properworks OS");
  assert.equal(titleWithCount("(3) Properworks OS", 4), "(4) Properworks OS");
  assert.equal(titleWithCount("(4) Properworks OS", 0), "Properworks OS");
});

const DAY_MS = 86_400_000;
const daysFromNow = (days) =>
  new Date(Date.now() + days * DAY_MS).toISOString();

/** A customer with promo consent whose car went home `daysAgo` days ago. */
function servedCustomer(db, actor, daysAgo) {
  const { workOrder } = walkIn(db, actor);
  db.prepare(
    "UPDATE work_orders SET status = 'handed_over', handed_over_at = ? WHERE id = ?",
  ).run(daysFromNow(-daysAgo), workOrder.id);
  updateCustomerConsent(db, actor, workOrder.customer_id, {
    promoConsent: true,
    promoOptOut: false,
  });
  return db
    .prepare("SELECT * FROM customers WHERE id = ?")
    .get(workOrder.customer_id);
}

const dueIds = (db, actor, now) =>
  listFollowupCandidates(db, actor, { now }).candidates.map(
    (candidate) => candidate.customerId,
  );

test("follow-up list only holds customers whose car went home long enough ago", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff, technician } = getActors(db);
  assert.equal(FOLLOWUP_WAIT_DAYS, 14);
  const due = servedCustomer(db, staff, 14);
  servedCustomer(db, staff, 13);
  const stillHere = servedCustomer(db, staff, 40);
  db.prepare(
    "UPDATE work_orders SET status = 'ready', handed_over_at = NULL WHERE customer_id = ?",
  ).run(stillHere.id);

  const { candidates, eligibleCount } = listFollowupCandidates(db, staff);
  assert.equal(eligibleCount, 1);
  assert.equal(candidates[0].customerId, due.id);
  assert.equal(candidates[0].lastServiceSummary, "Premium Wash");
  assert.match(candidates[0].whatsappUrl, /^https:\/\/wa\.me\/62\d+\?text=/u);
  assert.throws(() => listFollowupCandidates(db, technician), {
    statusCode: 403,
  });
  db.close();
});

test("a contacted customer leaves the list and returns after the waiting period", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const customer = servedCustomer(db, staff, 20);
  recordCustomerContact(db, staff, customer.id, {
    channel: "whatsapp",
    outcome: "sent",
  });
  assert.deepEqual(dueIds(db, staff), []);
  assert.deepEqual(dueIds(db, staff, daysFromNow(RECONTACT_WAIT_DAYS - 1)), []);
  assert.deepEqual(dueIds(db, staff, daysFromNow(RECONTACT_WAIT_DAYS + 0.01)), [
    customer.id,
  ]);
  db.close();
});

test("a postponed customer returns on the chosen date", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const customer = servedCustomer(db, staff, 20);
  const wibDay = (days) => toWibDateString(daysFromNow(days));
  recordCustomerContact(db, staff, customer.id, {
    channel: "phone",
    outcome: "postponed",
    snoozeUntil: wibDay(45),
  });
  assert.deepEqual(dueIds(db, staff, daysFromNow(44)), []);
  assert.deepEqual(dueIds(db, staff, daysFromNow(45)), [customer.id]);

  const refused = [
    { channel: "phone", outcome: "postponed" },
    { channel: "phone", outcome: "postponed", snoozeUntil: wibDay(0) },
    { channel: "phone", outcome: "postponed", snoozeUntil: wibDay(400) },
    { channel: "phone", outcome: "postponed", snoozeUntil: "2027-02-31" },
    { channel: "phone", outcome: "sent", snoozeUntil: wibDay(10) },
    { channel: "email", outcome: "sent" },
    { channel: "phone", outcome: "bebas" },
    { channel: "phone", outcome: "sent", notes: "x".repeat(1001) },
  ];
  for (const input of refused) {
    assert.throws(
      () => recordCustomerContact(db, staff, customer.id, input),
      { statusCode: 400 },
      JSON.stringify(input).slice(0, 90),
    );
  }
  assert.equal(listCustomerContacts(db, staff, customer.id).length, 1);
  assert.throws(
    () =>
      recordCustomerContact(db, staff, "tidak-ada", {
        channel: "phone",
        outcome: "sent",
      }),
    { statusCode: 404 },
  );
  db.close();
});

test("customers with a new booking or a car in the workshop are left out", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const booked = servedCustomer(db, staff, 30);
  // Sent from the public form: known by phone number only, not linked yet.
  createGuestBooking(db, {
    name: "Nama di Formulir",
    phone: booked.phone_display,
    email: "ulang@example.invalid",
    contactPreference: "whatsapp",
    serviceName: "Premium Wash",
    preferredDate: toWibDateString(daysFromNow(3)),
    preferredTime: "10:00",
    vehicleCount: 1,
    notes: "Data sintetis",
  });
  const inWorkshop = servedCustomer(db, staff, 30);
  const vehicle = db
    .prepare("SELECT id FROM vehicles WHERE customer_id = ?")
    .get(inWorkshop.id);
  checkInWorkOrder(db, staff, {
    customerId: inWorkshop.id,
    vehicleId: vehicle.id,
    serviceId: serviceByCode(db, "PW-WASH").id,
  });
  assert.deepEqual(dueIds(db, staff), []);
  db.prepare("UPDATE bookings SET status = 'cancelled'").run();
  assert.deepEqual(dueIds(db, staff), [booked.id]);
  db.close();
});

test("a customer with an appointment today is left out for the whole day", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const customer = servedCustomer(db, staff, 30);
  const today = toWibDateString(daysFromNow(0));
  const booking = createGuestBooking(db, {
    name: customer.full_name,
    phone: customer.phone_display,
    email: "hariini@example.invalid",
    contactPreference: "whatsapp",
    serviceName: "Premium Wash",
    preferredDate: toWibDateString(daysFromNow(1)),
    preferredTime: "10:00",
    vehicleCount: 1,
    notes: "Data sintetis",
  });
  db.prepare(
    "UPDATE bookings SET status = 'confirmed', confirmed_start_at = ? WHERE id = ?",
  ).run(parseWibLocalToIso(today, "10:00"), booking.id);

  assert.deepEqual(dueIds(db, staff, parseWibLocalToIso(today, "10:05")), []);
  assert.deepEqual(dueIds(db, staff, parseWibLocalToIso(today, "23:59")), []);
  // A no-show comes back the next day.
  const tomorrow = toWibDateString(daysFromNow(1));
  assert.deepEqual(dueIds(db, staff, parseWibLocalToIso(tomorrow, "00:01")), [
    customer.id,
  ]);
  db.close();
});

test("customers without promo consent are left out and counted", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const optedOut = servedCustomer(db, staff, 30);
  const noAnswer = servedCustomer(db, staff, 30);
  updateCustomerConsent(db, staff, optedOut.id, {
    promoConsent: false,
    promoOptOut: true,
  });
  updateCustomerConsent(db, staff, noAnswer.id, {
    promoConsent: false,
    promoOptOut: false,
  });
  const result = listFollowupCandidates(db, staff);
  assert.deepEqual(result.candidates, []);
  assert.equal(result.eligibleCount, 0);
  assert.equal(result.excludedOptOutCount, 1);
  assert.equal(result.excludedNoConsentCount, 1);
  db.close();
});

test("the assistant suggests the same customers and never sees contact notes", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const contacted = servedCustomer(db, staff, 30);
  const due = servedCustomer(db, staff, 25);
  const secret = "Catatan rahasia uji";
  recordCustomerContact(db, staff, contacted.id, {
    channel: "whatsapp",
    outcome: "replied",
    notes: secret,
  });
  const answer = executeAgentTool(
    db,
    staff,
    "get_followup_candidates_and_wa_draft",
  );
  assert.deepEqual(
    answer.data.candidates.map((candidate) => candidate.customerId),
    [due.id],
  );
  assert.deepEqual(dueIds(db, staff), [due.id]);
  assert.ok(!JSON.stringify(answer).includes(secret));
  const log = listAuditLogs(db, { limit: 50 }).find(
    (entry) => entry.action === "customer.contact_logged",
  );
  assert.ok(log);
  assert.ok(!JSON.stringify(log).includes(secret));
  db.close();
});

test("follow-up routes save a contact and show the history", async () => {
  await withServer(async ({ call, login, db }) => {
    const { staff } = getActors(db);
    const customer = servedCustomer(db, staff, 30);
    const contacts = `/api/os/customers/${customer.id}/contacts`;
    const cookie = await login("staff@properworks.local");
    const techCookie = await login("tech@properworks.local");
    const body = { channel: "whatsapp", outcome: "sent", notes: "Uji" };

    const list = await call("GET", "/api/os/followups", { cookie });
    assert.equal(list.json.eligibleCount, 1);
    const saved = await call("POST", contacts, { cookie, body });
    assert.equal(saved.status, 201, saved.text);
    const history = await call("GET", contacts, { cookie });
    assert.equal(history.json.contacts[0].notes, "Uji");
    assert.equal(history.json.contacts[0].actor_name, staff.name);
    const after = await call("GET", "/api/os/followups", { cookie });
    assert.equal(after.json.eligibleCount, 0);

    for (const [method, pathname] of [
      ["GET", "/api/os/followups"],
      ["GET", contacts],
      ["POST", contacts],
    ]) {
      const denied = await call(method, pathname, {
        cookie: techCookie,
        ...(method === "POST" ? { body } : {}),
      });
      assert.equal(denied.status, 403, `${method} ${pathname}`);
    }
  });
});

/** Opens a database that stopped at `version`, with one customer in it. */
function databaseAtVersion(file, version) {
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);",
  );
  const now = new Date().toISOString();
  for (const migration of MIGRATIONS.filter((m) => m.version <= version)) {
    db.exec(migration.sql);
    db.prepare("INSERT INTO schema_migrations VALUES (?, ?)").run(
      migration.version,
      now,
    );
  }
  db.prepare(
    "INSERT INTO customers (id, full_name, phone_display, phone_normalized, created_at, updated_at) VALUES ('lama', 'Pelanggan Lama', '0812-0000-9999', '6281200009999', ?, ?)",
  ).run(now, now);
  db.close();
}

test("a v5 backup still opens and keeps its data; a damaged v6 backup is refused", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-ideas-v6-"));
  try {
    const old = path.join(dir, "v5.sqlite");
    databaseAtVersion(old, 5);
    verifyBackupFile(old);
    const db = openDatabase({ dbPath: old, seed: true });
    const { owner } = getActors(db);
    assert.ok(db.prepare("SELECT 1 FROM customers WHERE id = 'lama'").get());
    assert.deepEqual(listCustomerContacts(db, owner, "lama"), []);
    const meta = await createBackup(db, old, owner);
    db.close();

    const backup = path.join(dir, "backups", meta.filename);
    verifyBackupFile(backup);
    const damaged = new DatabaseSync(backup);
    damaged.exec("DROP TABLE customer_contact_logs");
    damaged.close();
    assert.throws(() => verifyBackupFile(backup), { code: "INVALID_BACKUP" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const ARRIVAL = {
  scratches: "Baret halus pintu kiri",
  dents: "Penyok kecil bumper belakang",
  belongings: "Kacamata di laci",
};

test("arrival condition is kept with the job, with who recorded it", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff, technician } = getActors(db);
  for (const job of [
    walkIn(db, staff, { arrivalCondition: ARRIVAL }),
    bookingJob(db, staff, { arrivalCondition: ARRIVAL }),
  ]) {
    const { workOrder, arrivalCondition } = getWorkOrderById(
      db,
      technician,
      job.workOrder.id,
    );
    assert.deepEqual(arrivalCondition, {
      ...ARRIVAL,
      recordedByName: staff.name,
      recordedAt: workOrder.checked_in_at,
    });
  }
  const partial = walkIn(db, staff, {
    arrivalCondition: { scratches: "  Baret kap  ", dents: " " },
  });
  const detail = getWorkOrderById(db, staff, partial.workOrder.id);
  assert.equal(detail.arrivalCondition.scratches, "Baret kap");
  assert.equal(detail.arrivalCondition.dents, "");
  assert.equal(detail.arrivalCondition.belongings, "");

  // Free text stays in the detail view: not in lists and not in the audit log.
  const elsewhere = JSON.stringify([
    listWorkOrders(db, staff),
    listWorkOrders(db, technician),
    listAuditLogs(db, { limit: 200 }),
  ]);
  for (const text of Object.values(ARRIVAL)) {
    assert.ok(!elsewhere.includes(text), text);
  }
  db.close();
});

test("condition typed for a job that already exists is saved or reported, never dropped", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner, staff } = getActors(db);
  const { workOrder } = bookingJob(db, owner);
  const again = (arrivalCondition) =>
    checkInWorkOrder(db, staff, {
      bookingId: workOrder.booking_id,
      arrivalCondition,
    });
  const stored = () =>
    getWorkOrderById(db, staff, workOrder.id).arrivalCondition;

  const late = again(ARRIVAL);
  assert.equal(late.created, false);
  assert.equal(late.arrivalConditionSaved, true);
  assert.equal(stored().scratches, ARRIVAL.scratches);
  assert.equal(stored().recordedByName, staff.name);
  const entry = listAuditLogs(db, { limit: 200 }).find(
    (log) => log.action === "work_order.arrival_condition",
  );
  assert.ok(entry, "the later note is audited");
  assert.ok(!JSON.stringify(entry).includes(ARRIVAL.scratches));

  // Same text again (a retried request) and no text at all: nothing is lost.
  assert.equal(again(ARRIVAL).arrivalConditionSaved, true);
  assert.equal(again(undefined).arrivalConditionSaved, true);
  // Different text never replaces the first record.
  assert.equal(again({ scratches: "Baret lain" }).arrivalConditionSaved, false);
  assert.equal(stored().scratches, ARRIVAL.scratches);

  // Once work has moved on, the text no longer describes the arrival.
  const started = bookingJob(db, owner).workOrder;
  db.prepare("UPDATE work_orders SET status = 'ready' WHERE id = ?").run(
    started.id,
  );
  const tooLate = checkInWorkOrder(db, staff, {
    bookingId: started.booking_id,
    arrivalCondition: ARRIVAL,
  });
  assert.equal(tooLate.arrivalConditionSaved, false);
  assert.equal(getWorkOrderById(db, staff, started.id).arrivalCondition, null);
  db.close();
});

test("the arrival condition stays out of finished invoices", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner } = getActors(db);
  const { workOrder } = walkIn(db, owner, { arrivalCondition: ARRIVAL });
  db.prepare(
    "UPDATE work_orders SET status = 'ready', qc_passed = 1 WHERE id = ?",
  ).run(workOrder.id);
  const { id } = db
    .prepare("SELECT id FROM invoices WHERE work_order_id = ?")
    .get(workOrder.id);
  db.prepare(
    "UPDATE invoice_lines SET unit_price_idr = 1000, line_total_idr = 1000 WHERE invoice_id = ?",
  ).run(id);
  finalizeInvoice(db, owner, id);
  const detail = JSON.stringify(getInvoiceDetail(db, owner, id));
  assert.ok(detail.includes(workOrder.wo_number));
  for (const text of Object.values(ARRIVAL)) {
    assert.ok(!detail.includes(text), text);
  }
  db.close();
});

test("an empty arrival condition reads as not recorded", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  for (const overrides of [
    {},
    { arrivalCondition: null },
    { arrivalCondition: { scratches: " ", dents: "" } },
  ]) {
    const { workOrder } = walkIn(db, staff, overrides);
    assert.equal(
      getWorkOrderById(db, staff, workOrder.id).arrivalCondition,
      null,
    );
  }
  db.close();
});

test("an invalid arrival condition creates no job", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  for (const arrivalCondition of [
    { scratches: "x".repeat(501) },
    { dents: 5 },
    "Baret",
    ["Baret"],
  ]) {
    assert.throws(() => walkIn(db, staff, { arrivalCondition }), {
      statusCode: 400,
    });
  }
  assert.deepEqual(listWorkOrders(db, staff), []);
  db.close();
});

test("a v6 database keeps its jobs after the upgrade; a damaged v7 backup is refused", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-ideas-v7-"));
  try {
    const file = path.join(dir, "v6.sqlite");
    databaseAtVersion(file, 6);
    const old = new DatabaseSync(file);
    const now = new Date().toISOString();
    old.exec(`
      INSERT INTO vehicles (id, customer_id, plate_number, plate_normalized, make_model, created_at, updated_at)
      VALUES ('mobil', 'lama', 'AG 1 LM', 'AG1LM', 'Sedan Lama', '${now}', '${now}');
      INSERT INTO work_orders (id, wo_number, customer_id, vehicle_id, service_summary, status, checked_in_at, created_at, updated_at)
      VALUES ('wo-lama', 'WO-LAMA', 'lama', 'mobil', 'Cuci', 'ready', '${now}', '${now}', '${now}');
    `);
    old.close();
    verifyBackupFile(file);

    const db = openDatabase({ dbPath: file, seed: true });
    const { owner } = getActors(db);
    const detail = getWorkOrderById(db, owner, "wo-lama");
    assert.equal(detail.workOrder.wo_number, "WO-LAMA");
    assert.equal(detail.arrivalCondition, null);
    const meta = await createBackup(db, file, owner);
    db.close();

    const backup = path.join(dir, "backups", meta.filename);
    verifyBackupFile(backup);
    const damaged = new DatabaseSync(backup);
    damaged.exec("ALTER TABLE work_orders DROP COLUMN arrival_dents");
    damaged.close();
    assert.throws(() => verifyBackupFile(backup), { code: "INVALID_BACKUP" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const CARE_PENDING = "Panduan perawatan untuk layanan ini belum disetujui.";

function finishedJob(db, actor, overrides = {}, status = "ready") {
  const { workOrder } = walkIn(db, actor, overrides);
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE work_orders
    SET status = ?, qc_passed = 1, qc_at = ?, qc_checklist_json = ?,
        qc_notes = 'Catatan QC internal'
    WHERE id = ?
  `).run(
    status,
    now,
    JSON.stringify([
      { item: "Panel <bersih>", passed: true, note: "Catatan item internal" },
    ]),
    workOrder.id,
  );
  if (status === "handed_over") {
    db.prepare(
      "UPDATE work_orders SET handed_over_at = ?, handover_receiver_name = 'Penerima Uji' WHERE id = ?",
    ).run(now, workOrder.id);
  }
  return workOrder;
}

function careArticle(db, owner, overrides = {}) {
  return createKnowledge(db, owner, {
    slug: "perawatan-pw-coat",
    category: "sop",
    title: "Perawatan Coating",
    content: "Tunggu tujuh hari.\nPakai <sampo> lembut.",
    version: "v1",
    verifiedByPic: true,
    ...overrides,
  });
}

test("service record prints once the job is ready, never before", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner, staff } = getActors(db);
  for (const status of ["checked_in", "in_progress", "qc", "cancelled"]) {
    const job = finishedJob(db, staff, {}, status);
    assert.throws(() => renderServiceRecordHtml(db, staff, job.id), {
      statusCode: 409,
    });
  }
  for (const status of ["ready", "handed_over"]) {
    const job = finishedJob(db, staff, { arrivalCondition: ARRIVAL }, status);
    const html = renderServiceRecordHtml(db, owner, job.id);
    assert.ok(html.includes(job.wo_number));
    assert.ok(html.includes("Panel &lt;bersih&gt;"));
    assert.ok(!html.includes("Panel <bersih>"));
    assert.equal(html.includes("Penerima Uji"), status === "handed_over");
    assert.doesNotMatch(html, /internal|Rp\s?\d|garansi/iu);
    for (const text of Object.values(ARRIVAL)) assert.ok(!html.includes(text));
    assert.match(html, /<meta name="text-scale" content="scale"/u);
    assert.doesNotMatch(html, /font-size:\s*[\d.]+px/u);
  }
  assert.throws(() => renderServiceRecordHtml(db, staff, "tidak-ada"), {
    statusCode: 404,
  });
  db.close();
});

test("service record shows care text only while it is approved and active", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { owner, staff } = getActors(db);
  const coat = serviceByCode(db, "PW-COAT");
  const wash = serviceByCode(db, "PW-WASH");
  const coatJob = finishedJob(db, staff, { serviceId: coat.id });
  const washJob = finishedJob(db, staff, { serviceId: wash.id });
  const print = (job) => renderServiceRecordHtml(db, staff, job.id);

  assert.ok(print(coatJob).includes(CARE_PENDING));
  const article = careArticle(db, owner, { verifiedByPic: false });
  assert.ok(print(coatJob).includes(CARE_PENDING));
  assert.ok(!print(coatJob).includes("Tunggu tujuh hari."));

  updateKnowledge(db, owner, article.id, { verifiedByPic: true });
  assert.ok(print(coatJob).includes("Tunggu tujuh hari."));
  assert.ok(print(coatJob).includes("Pakai &lt;sampo&gt; lembut."));
  assert.ok(!print(coatJob).includes(CARE_PENDING));
  assert.ok(print(washJob).includes(CARE_PENDING));

  updateKnowledge(db, owner, article.id, { active: false });
  assert.ok(print(coatJob).includes(CARE_PENDING));
  assert.ok(!print(coatJob).includes("Tunggu tujuh hari."));
  db.close();
});

test("service record route hides the customer from technicians", async () => {
  await withServer(async ({ call, login, db }) => {
    const { staff } = getActors(db);
    const job = finishedJob(db, staff);
    const { customer } = getWorkOrderById(db, staff, job.id);
    const url = `/api/os/work-orders/${job.id}/service-record`;

    assert.equal((await call("GET", url)).status, 401);

    const forStaff = await call("GET", url, {
      cookie: await login(staff.email),
    });
    assert.equal(forStaff.status, 200);
    assert.match(forStaff.res.headers.get("content-type"), /text\/html/u);
    assert.match(
      forStaff.res.headers.get("content-security-policy"),
      /default-src 'none'/u,
    );
    assert.ok(forStaff.text.includes(customer.full_name));
    assert.ok(!forStaff.text.includes(customer.phone_display));

    const { technician } = getActors(db);
    const forTechnician = await call("GET", url, {
      cookie: await login(technician.email),
    });
    assert.equal(forTechnician.status, 200);
    assert.ok(!forTechnician.text.includes(customer.full_name));
    assert.ok(!forTechnician.text.includes(customer.phone_display));
  });
});

test("dashboard opens only the views a role may use", () => {
  const owner = getRolePermissions("owner");
  const staff = getRolePermissions("staff");
  const technician = getRolePermissions("technician");

  for (const view of ["work-orders", "agent", "knowledge", "account"]) {
    assert.equal(resolveView(view, technician), view);
  }
  assert.equal(resolveView("invoices", technician), "overview");
  assert.equal(resolveView("invoices", staff), "invoices");
  assert.equal(resolveView("invoices", owner), "invoices");
  assert.equal(parseInitialView("?view=settings"), "settings");
  assert.equal(resolveView("settings", technician), "overview");
  assert.equal(resolveView("settings", staff), "overview");
  assert.equal(resolveView("settings", owner), "settings");
  assert.equal(parseInitialView("?view=customers"), "customers");
  assert.equal(parseInitialView("?view=bookings"), "bookings");
  assert.equal(resolveView("bookings", technician), "bookings");
  assert.equal(resolveView("customers", technician), "overview");
  assert.equal(resolveView("customers", staff), "customers");
  // Half of the finance permissions is not enough to show money.
  assert.equal(resolveView("invoices", ["invoices:read"]), "overview");

  assert.equal(parseInitialView("?view=invoices"), "invoices");
  assert.equal(parseInitialView("?view=bogus"), "overview");
  assert.equal(parseInitialView("?view=toString"), "overview");
  assert.equal(parseInitialView("?checkinBooking=b1"), "work-orders");
  assert.equal(parseInitialView(""), "overview");
});

test("signing out never hides that the server may still keep the session", async () => {
  const calls = [];
  const ok = async (url, init) => {
    calls.push([url, init.method]);
    return { ok: true };
  };
  assert.equal(await signOut(ok), null);
  assert.deepEqual(calls, [["/api/os/auth/logout", "POST"]]);

  const expired = async () => {
    throw new OsApiError(401, "UNAUTHORIZED", "Sesi berakhir.");
  };
  assert.equal(await signOut(expired), null);

  const offline = async () => {
    throw new TypeError("fetch failed");
  };
  assert.match(await signOut(offline), /belum memastikan/u);
});

test("login screen shows the server reason and a plain text when offline", () => {
  assert.equal(
    loginErrorText(
      new OsApiError(401, "INVALID_CREDENTIALS", "Email atau sandi salah."),
    ),
    "Email atau sandi salah.",
  );
  assert.equal(
    loginErrorText(new TypeError("fetch failed")),
    "Tidak dapat terhubung ke server Properworks OS.",
  );
});

test("follow-up list says who is left out and why, and nothing when nobody is", () => {
  const list = { excludedOptOutCount: 0, excludedNoConsentCount: 0 };
  assert.equal(excludedFollowupText(list), "");
  assert.equal(
    excludedFollowupText({ ...list, excludedNoConsentCount: 2 }),
    "Tidak ditampilkan: 2 pelanggan belum memberi izin promo.",
  );
  assert.equal(
    excludedFollowupText({ excludedOptOutCount: 1, excludedNoConsentCount: 2 }),
    "Tidak ditampilkan: 1 pelanggan menolak promo, 2 pelanggan belum memberi izin promo.",
  );
});

test("a dashboard link can open one booking or an empty booking form", () => {
  assert.deepEqual(parseBookingStart("?view=bookings&booking=b-1"), {
    bookingId: "b-1",
  });
  assert.deepEqual(parseBookingStart("?view=bookings&action=new"), {
    form: true,
  });
  assert.equal(parseBookingStart("?view=bookings"), null);
  assert.equal(parseBookingStart("?view=invoices&booking=b-1"), null);
});

test("booking search finds a guest by phone and never fails on missing data", () => {
  const row = {
    reference_code: "PW-1001",
    service_name: "Detailing",
    plate_number: null,
    make_model: null,
    guest_name: "Tamu Uji",
    guest_phone: "0812-0000-0001",
  };
  assert.equal(matchesBookingSearch(row, ""), true);
  assert.equal(matchesBookingSearch(row, "  tamu "), true);
  assert.equal(matchesBookingSearch(row, "0812-0000"), true);
  assert.equal(matchesBookingSearch(row, "pw-1001"), true);
  assert.equal(matchesBookingSearch(row, "coating"), false);
});

test("check-in can pick any confirmed booking, whatever its date", async () => {
  const realFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return new Response(JSON.stringify({ bookings: [{ id: "b-later" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const rows = await loadConfirmedBookings(new AbortController().signal);
    assert.deepEqual(rows, [{ id: "b-later" }]);
    assert.deepEqual(urls, ["/api/os/bookings?status=confirmed"]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a job is late only while it is open and past its estimated end", () => {
  const now = Date.parse("2026-12-29T03:00:00.000Z");
  const late = {
    status: "in_progress",
    estimated_end_at: "2026-12-29T02:59:00.000Z",
  };
  assert.equal(isWorkOrderOverdue(late, now), true);
  assert.equal(isWorkOrderOverdue({ ...late, status: "ready" }, now), true);
  assert.equal(
    isWorkOrderOverdue({ ...late, status: "handed_over" }, now),
    false,
  );
  assert.equal(
    isWorkOrderOverdue({ ...late, status: "cancelled" }, now),
    false,
  );
  assert.equal(
    isWorkOrderOverdue({ ...late, estimated_end_at: null }, now),
    false,
  );
  assert.equal(
    isWorkOrderOverdue(
      { ...late, estimated_end_at: "2026-12-29T03:01:00.000Z" },
      now,
    ),
    false,
  );
});

test("an AI draft only passes on known booking fields and real WhatsApp links", () => {
  assert.equal(
    safeWhatsappUrl({ whatsappUrl: "https://wa.me/620000000001?text=Halo" }),
    "https://wa.me/620000000001?text=Halo",
  );
  assert.equal(
    safeWhatsappUrl({ whatsappUrl: "https://example.com/wa.me/" }),
    null,
  );
  assert.equal(safeWhatsappUrl({ whatsappUrl: "javascript:alert(1)" }), null);
  assert.equal(safeWhatsappUrl({}), null);

  const draft = toBookingPrefill({
    serviceName: " Detailing ",
    startDate: "2026-12-30",
    startTime: 9,
    referralChannel: "billboard",
    unknown: "x",
  });
  assert.deepEqual(draft, {
    serviceName: "Detailing",
    startDate: "2026-12-30",
  });
  assert.equal(
    toBookingPrefill({ referralChannel: "sales_dealer" }).referralChannel,
    "sales_dealer",
  );
});

test("the old /os/ screens are gone and nothing in the app links to them", () => {
  for (const gone of [
    "src/components/os",
    "src/pages/os",
    "src/layouts/OsLayout.astro",
  ]) {
    assert.equal(existsSync(path.join(capsuleDir, gone)), false, gone);
  }
  const sources = readdirSync(path.join(capsuleDir, "src"), {
    recursive: true,
    withFileTypes: true,
  }).filter((entry) => entry.isFile() && /\.(tsx?|astro)$/u.test(entry.name));
  assert.ok(sources.length > 50);
  for (const entry of sources) {
    const file = path.join(entry.parentPath, entry.name);
    assert.doesNotMatch(readFileSync(file, "utf8"), /["'`(]\/os[/?"'`]/u, file);
  }
});

test("older open jobs and unpaid invoices stay listed after 300 newer ones", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  const newestInvoices = Array.from({ length: 300 }, (_, i) => ({
    id: `inv-${i}`,
    created_at: "2026-12-28T00:00:00.000Z",
  }));
  const newestJobs = Array.from({ length: 300 }, (_, i) => ({
    id: `wo-${i}`,
    checked_in_at: "2026-12-28T00:00:00.000Z",
  }));
  const answers = {
    "/api/os/invoices": { invoices: newestInvoices },
    "/api/os/invoices?unpaidOnly=1": {
      invoices: [
        newestInvoices[4],
        { id: "old-unpaid", created_at: "2026-01-02T00:00:00.000Z" },
      ],
    },
    "/api/os/invoices?status=draft": {
      invoices: [{ id: "old-draft", created_at: "2026-02-02T00:00:00.000Z" }],
    },
    "/api/os/work-orders": { workOrders: newestJobs },
    "/api/os/work-orders?status=checked_in": { workOrders: [newestJobs[0]] },
    "/api/os/work-orders?status=in_progress": {
      workOrders: [
        { id: "old-job", checked_in_at: "2026-01-05T00:00:00.000Z" },
      ],
    },
    "/api/os/work-orders?status=qc": { workOrders: [] },
    "/api/os/work-orders?status=ready": {
      workOrders: [
        { id: "old-ready", checked_in_at: "2026-02-05T00:00:00.000Z" },
      ],
    },
  };
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return Response.json(answers[String(url)]);
  };
  try {
    const invoices = await loadInvoicesAll();
    assert.equal(invoices.length, 302);
    assert.deepEqual(
      invoices.slice(300).map((row) => row.id),
      ["old-draft", "old-unpaid"],
    );
    const jobs = await loadWorkOrdersAll();
    assert.equal(jobs.length, 302);
    assert.deepEqual(
      jobs.slice(300).map((row) => row.id),
      ["old-ready", "old-job"],
    );
    assert.deepEqual(calls.sort(), Object.keys(answers).sort());

    calls.length = 0;
    answers["/api/os/invoices"] = { invoices: newestInvoices.slice(0, 3) };
    answers["/api/os/work-orders"] = { workOrders: newestJobs.slice(0, 3) };
    assert.equal((await loadInvoicesAll()).length, 3);
    assert.equal((await loadWorkOrdersAll()).length, 3);
    assert.deepEqual(calls, ["/api/os/invoices", "/api/os/work-orders"]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("typed work order and payment details count as unsaved work", () => {
  const detail = {
    workOrder: {
      qc_checklist_json: "not json",
      qc_notes: "",
      approved_by_name: null,
      approval_note: "",
      handover_receiver_name: null,
      handover_notes: "",
    },
    customer: { full_name: "Pelanggan Uji" },
  };
  const form = workOrderFormFrom(detail);
  assert.deepEqual(form, {
    qcItems: [{ item: "Inspeksi akhir kendaraan", passed: false, note: "" }],
    qcNotes: "",
    approvedByName: "Pelanggan Uji",
    approvalNote: "",
    receiverName: "Pelanggan Uji",
    handoverNotes: "",
  });
  assert.equal(isWorkOrderFormDirty(detail, form), false);
  for (const change of [
    { qcItems: [{ ...form.qcItems[0], passed: true }] },
    { qcItems: [...form.qcItems, { item: "Kaca", passed: false, note: "" }] },
    { qcNotes: "Sudah dicek" },
    { approvedByName: "Orang lain" },
    { approvalNote: "Lewat telepon" },
    { receiverName: "Sopir" },
    { handoverNotes: "Kunci di laci" },
  ]) {
    assert.equal(
      isWorkOrderFormDirty(detail, { ...form, ...change }),
      true,
      JSON.stringify(change),
    );
  }

  const owed = { balance_idr: 250000 };
  assert.equal(defaultPaymentAmount(owed), "250000");
  assert.equal(defaultPaymentAmount({ balance_idr: 0 }), "");
  assert.equal(isPaymentFormDirty(owed, "250000", ""), false);
  assert.equal(isPaymentFormDirty(owed, "100000", ""), true);
  assert.equal(isPaymentFormDirty(owed, "250000", "TRX-1"), true);
});

test("logging a contact adds one line and leaves the booking itself alone", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  const { staff } = getActors(db);
  const { id } = createGuestBooking(db, {
    name: "Pengunjung Uji",
    phone: "0812-0000-7777",
    email: "uji@example.invalid",
    contactPreference: "whatsapp",
    serviceName: "Premium Wash",
    preferredDate: "2027-06-01",
    preferredTime: "10:00",
    vehicleCount: 1,
    notes: "Data sintetis",
  });
  const before = getBookingById(db, staff, id);
  const contact = recordBookingContact(db, staff, id, {
    channel: "phone",
    outcome: "Setuju jam 14.00",
  });

  const shown = withContactLogged(before, contact);
  assert.equal(shown.booking, before.booking);
  // Same screen as a full reload, so no reload is needed.
  assert.deepEqual(
    shown.contactLogs.map((log) => ({ ...log })),
    getBookingById(db, staff, id).contactLogs.map((log) => ({ ...log })),
  );
  assert.equal(
    getBookingById(db, staff, id).booking.version,
    before.booking.version,
  );

  // The booking may have been opened again before the answer came back.
  assert.equal(withContactLogged(shown, contact), shown);
  const other = { ...before, booking: { ...before.booking, id: "lain" } };
  assert.equal(withContactLogged(other, contact), other);
  assert.equal(withContactLogged(null, contact), null);
  db.close();
});

test("the bookings screen keeps typed changes when a contact is logged", () => {
  const source = readFileSync(
    path.join(capsuleDir, "src/components/overview/BookingsView.tsx"),
    "utf8",
  );
  const handler = source.match(
    /async function handleLogContact\([\s\S]*?\n {2}\}\n/u,
  );
  assert.ok(handler);
  assert.match(handler[0], /withContactLogged\(current, contact\)/u);
  assert.doesNotMatch(
    handler[0],
    /loadBookingDetail|onRefreshAll|setConfirmed|setStaffNotes/u,
  );
  assert.match(handler[0], /activeSelectedIdRef\.current !== mutatedId/u);
  // Text typed while saving stays, and a failure names its own booking.
  assert.doesNotMatch(handler[0], /setContact(?:Outcome|Notes)\(""\)/u);
  assert.match(handler[0], /typed === contactOutcome \? "" : typed/u);
  assert.match(handler[0], /typed === contactNotes \? "" : typed/u);
  assert.match(handler[0], /booking \$\{reference\} belum tercatat/u);

  const onSelect = source.match(
    /useEffect\(\(\) => \{\s*activeSelectedIdRef\.current = selectedId;[\s\S]*?\}, \[selectedId, loadBookingDetail\]\);/u,
  );
  assert.ok(onSelect);
  assert.match(onSelect[0], /setContactOutcome\(""\)/u);
  assert.match(onSelect[0], /setContactNotes\(""\)/u);
});

test("a late or background answer never replaces the open record", () => {
  for (const file of ["InvoicesView.tsx", "WorkOrdersView.tsx"]) {
    const source = readFileSync(
      path.join(capsuleDir, "src/components/overview", file),
      "utf8",
    );
    assert.match(source, /reqId !== detailReqRef\.current/u, file);
    assert.match(source, /background && dirtyRef\.current/u, file);
    assert.match(source, /selectedIdRef\.current !== \w+/u, file);
  }
});

test("a consent question closes when another customer opens", () => {
  const source = readFileSync(
    path.join(capsuleDir, "src/components/overview/CustomersView.tsx"),
    "utf8",
  );
  const onSelect = source.match(
    /useEffect\(\(\) => \{\s*activeSelectedIdRef\.current = selectedId;[\s\S]*?\}, \[selectedId, loadDetail\]\);/u,
  );
  assert.ok(onSelect);
  assert.match(onSelect[0], /setPendingConsentChange\(null\)/u);
});

test("a half-typed vehicle does not follow staff to another customer", () => {
  const source = readFileSync(
    path.join(capsuleDir, "src/components/overview/CustomersView.tsx"),
    "utf8",
  );
  const start = source.indexOf("activeSelectedIdRef.current = selectedId;");
  const onSwitch = source.slice(start, source.indexOf("}, [selectedId", start));
  for (const field of ["PlateNumber", "MakeModel", "Color", "Year"]) {
    assert.ok(onSwitch.includes(`set${field}("")`), field);
  }
  // A late answer for the previous customer leaves the new form alone.
  assert.match(
    source,
    /if \(activeSelectedIdRef\.current === mutatedId\) \{\s*setPlateNumber\(""\)/u,
  );
});
