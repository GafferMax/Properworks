import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { OsApiError } from "../src/components/overview/api-client.ts";
import { listAuditLogs, recordAudit } from "../src/os/audit.mjs";
import {
  authenticateSessionToken,
  buildSessionCookie,
  createUser,
  hashPassword,
  loginWithPassword,
  logoutSessionToken,
  parseCookieHeader,
  setUserActive,
  verifyPassword,
} from "../src/os/auth.mjs";
import {
  createBackup,
  listBackups,
  restoreBackup,
  verifyBackupFile,
} from "../src/os/backup.mjs";
import {
  openDatabase,
  resolveDbPath,
  seedDemoData,
  withTransaction,
} from "../src/os/db.mjs";
import { OsError, formatOsError } from "../src/os/errors.mjs";
import { hasPermission, requirePermission } from "../src/os/rbac.mjs";
import { createOsContext } from "../src/os/router.mjs";
import {
  formatWibDateTime,
  parseWibLocalToIso,
  toWibDateString,
} from "../src/os/time.mjs";
import { createRequestHandler } from "../src/server-app.mjs";

const capsuleDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const distDir = path.join(capsuleDir, "dist");

let httpServer;
let baseUrl;
let httpTempDir;
let httpOsCtx;

function extractCookiePair(setCookieHeader) {
  assert.ok(setCookieHeader, "Expected Set-Cookie header");
  return setCookieHeader.split(";")[0];
}

function unsetEnv(key) {
  Reflect.deleteProperty(process.env, key);
}

function restoreEnv(key, value) {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, key);
  } else {
    process.env[key] = value;
  }
}

before(async () => {
  if (!existsSync(path.join(distDir, "index.html"))) {
    const built = spawnSync(process.execPath, ["scripts/build.mjs"], {
      cwd: capsuleDir,
      stdio: "inherit",
    });
    assert.equal(built.status, 0, "Build must succeed before HTTP tests");
  }
  httpTempDir = mkdtempSync(path.join(os.tmpdir(), "pw-os-http-"));
  const dbPath = path.join(httpTempDir, "properworks.sqlite");
  httpOsCtx = createOsContext({ dbPath, rootDir: distDir, seed: true });
  const handler = createRequestHandler(distDir, { osContext: httpOsCtx });
  httpServer = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end("Internal Server Error");
    });
  });
  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  httpOsCtx?.close();
  if (httpTempDir) {
    rmSync(httpTempDir, { recursive: true, force: true });
  }
});

test("WIB time helpers convert Asia/Jakarta dates unambiguously without date drift", () => {
  const iso = parseWibLocalToIso("2026-12-30", "09:30");
  assert.equal(iso, "2026-12-30T02:30:00.000Z");
  assert.equal(toWibDateString(iso), "2026-12-30");
  assert.match(formatWibDateTime(iso), /WIB$/u);
  assert.throws(() => parseWibLocalToIso("2026-02-30", "09:00"));
  assert.throws(() => parseWibLocalToIso("2026-12-30", "25:00"));
});

test("resolveDbPath never places SQLite file inside dist/ build directory", () => {
  const fakeDist = mkdtempSync(path.join(os.tmpdir(), "pw-dist-"));
  try {
    writeFileSync(path.join(fakeDist, "build-manifest.json"), "{}");
    const resolved = resolveDbPath({ rootDir: fakeDist });
    assert.equal(
      path.relative(fakeDist, resolved).startsWith(".."),
      true,
      `Expected DB outside dist, got ${resolved}`,
    );
  } finally {
    rmSync(fakeDist, { recursive: true, force: true });
  }
});

test("openDatabase applies migration v1, enforces foreign keys, and seeds 3 roles + 4 services idempotently", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const fk = db.prepare("PRAGMA foreign_keys").get();
    assert.equal(fk.foreign_keys, 1);

    const users = db
      .prepare("SELECT email, role, active FROM users ORDER BY role")
      .all();
    assert.equal(users.length, 3);
    assert.deepEqual(
      users.map((u) => u.role),
      ["owner", "staff", "technician"],
    );

    const services = db
      .prepare(
        "SELECT code, category, price_verified FROM services ORDER BY code",
      )
      .all();
    assert.equal(services.length, 4);
    assert.equal(
      services.every((s) => s.price_verified === 0),
      true,
    );

    const second = seedDemoData(db);
    assert.equal(second.seeded, false);
  } finally {
    db.close();
  }
});

test("formatOsError masks unknown internals and withTransaction rolls back on error", () => {
  const known = formatOsError(
    new OsError(400, "INVALID_INPUT", "Masukan tidak valid.", {
      field: "date",
    }),
  );
  assert.equal(known.statusCode, 400);
  assert.deepEqual(known.body, {
    error: {
      code: "INVALID_INPUT",
      message: "Masukan tidak valid.",
      details: { field: "date" },
    },
  });

  const unknown = formatOsError(new Error("SQLITE_ERROR: secret table dump"));
  assert.equal(unknown.statusCode, 500);
  assert.equal(unknown.body.error.code, "INTERNAL_ERROR");
  assert.doesNotMatch(unknown.body.error.message, /SQLITE_ERROR|secret/iu);

  const db = openDatabase({ dbPath: ":memory:", seed: false });
  try {
    assert.throws(() => {
      withTransaction(db, () => {
        db.prepare(
          "INSERT INTO services (id, code, name, category, default_duration_min, estimated_price_idr, price_verified, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)",
        ).run(
          "svc-rollback",
          "PW-ROLLBACK",
          "Rollback Test",
          "wash",
          60,
          100000,
          "2026-12-27T00:00:00.000Z",
          "2026-12-27T00:00:00.000Z",
        );
        throw new Error("boom");
      });
    });
    const row = db
      .prepare("SELECT id FROM services WHERE id = ?")
      .get("svc-rollback");
    assert.equal(row, undefined);
  } finally {
    db.close();
  }
});

test("RBAC denies technician access to customer PII, invoices, payments, and user management", () => {
  assert.equal(hasPermission("owner", "users:manage"), true);
  assert.equal(hasPermission("owner", "backup:manage"), true);
  assert.equal(hasPermission("staff", "bookings:write"), true);
  assert.equal(hasPermission("staff", "invoices:write"), true);
  assert.equal(hasPermission("staff", "invoices:void"), false);
  assert.equal(hasPermission("staff", "users:manage"), false);
  assert.equal(hasPermission("technician", "work_orders:progress"), true);
  assert.equal(hasPermission("technician", "customers:read"), false);
  assert.equal(hasPermission("technician", "invoices:read"), false);
  assert.equal(hasPermission("technician", "payments:read"), false);
  assert.throws(
    () =>
      requirePermission(
        {
          id: "u1",
          email: "t@x",
          name: "T",
          role: "technician",
          active: true,
        },
        "invoices:read",
      ),
    (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
  );
  assert.throws(
    () => requirePermission(null, "dashboard:read"),
    (err) => err.statusCode === 401 && err.code === "UNAUTHORIZED",
  );
});

test("Auth hashes passwords with per-user scrypt salt, validates sessions, and immediately invalidates deactivated accounts", () => {
  const h1 = hashPassword("Secret123!");
  const h2 = hashPassword("Secret123!");
  assert.notEqual(h1, h2);
  assert.equal(verifyPassword("Secret123!", h1), true);
  assert.equal(verifyPassword("WrongPass!", h1), false);

  const cookie = buildSessionCookie("abc123", {
    secure: true,
    maxAgeSec: 3600,
  });
  assert.match(cookie, /pw_os_session=abc123/u);
  assert.match(cookie, /HttpOnly/u);
  assert.match(cookie, /SameSite=Lax/u);
  assert.match(cookie, /Secure/u);
  assert.deepEqual(parseCookieHeader("foo=bar; pw_os_session=abc123"), {
    foo: "bar",
    pw_os_session: "abc123",
  });

  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const ownerSession = loginWithPassword(
      db,
      "owner@properworks.local",
      "ProperworksDemo2026!",
    );
    assert.equal(ownerSession.user.role, "owner");

    assert.throws(
      () => setUserActive(db, ownerSession.user, ownerSession.user.id, false),
      (err) => err.statusCode === 400,
    );

    const created = createUser(db, ownerSession.user, {
      email: "frontdesk2@properworks.local",
      name: "Frontdesk Dua",
      role: "staff",
      password: "PasswordBaru123!",
    });
    const staffSession = loginWithPassword(
      db,
      created.email,
      "PasswordBaru123!",
    );
    assert.equal(
      authenticateSessionToken(db, staffSession.token)?.id,
      created.id,
    );

    setUserActive(db, ownerSession.user, created.id, false);
    assert.equal(authenticateSessionToken(db, staffSession.token), null);

    // Deactivated account cannot log in again
    assert.throws(
      () => loginWithPassword(db, created.email, "PasswordBaru123!"),
      (err) => err.statusCode === 401,
    );

    logoutSessionToken(db, ownerSession.token);
    assert.equal(authenticateSessionToken(db, ownerSession.token), null);

    // Audit metadata strips sensitive keys recursively
    recordAudit(db, {
      actorUserId: ownerSession.user.id,
      actorRole: ownerSession.user.role,
      action: "audit.sanitize_check",
      entityType: "system",
      entityId: "sys-1",
      metadata: {
        safeKey: "ok",
        password: "leak",
        nested: { apiToken: "leak", secretValue: "leak", note: "kept" },
      },
    });

    const logs = listAuditLogs(db, { limit: 20 });
    assert.equal(
      logs.some(
        (l) => l.action === "user.create" && l.entity_id === created.id,
      ),
      true,
    );
    assert.equal(
      logs.some(
        (l) => l.action === "user.deactivate" && l.entity_id === created.id,
      ),
      true,
    );
    const sanitized = logs.find((l) => l.action === "audit.sanitize_check");
    assert.ok(sanitized);
    assert.doesNotMatch(sanitized.metadata_json, /leak/u);
    assert.match(sanitized.metadata_json, /"safeKey":"ok"/u);
  } finally {
    db.close();
  }
});

test("Backup and restore recover deleted records and reject path traversal or corrupted files", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-bkp-"));
  const dbPath = path.join(dir, "properworks.sqlite");
  let db = openDatabase({ dbPath, seed: true });
  try {
    const owner = loginWithPassword(
      db,
      "owner@properworks.local",
      "ProperworksDemo2026!",
    ).user;
    const created = createUser(db, owner, {
      email: "before-backup@properworks.local",
      name: "User Sebelum Backup",
      role: "staff",
      password: "PasswordValid123!",
    });

    const snap = await createBackup(db, dbPath, owner);
    assert.match(snap.filename, /^properworks-backup-.*\.sqlite$/u);
    assert.ok(snap.bytes > 0);
    assert.match(snap.sha256, /^[a-f0-9]{64}$/u);

    const listed = await listBackups(dbPath);
    assert.equal(
      listed.some((b) => b.filename === snap.filename),
      true,
    );

    // Mutate after backup
    db.prepare("DELETE FROM users WHERE id = ?").run(created.id);
    assert.equal(
      db.prepare("SELECT id FROM users WHERE id = ?").get(created.id),
      undefined,
    );

    // Reject traversal
    await assert.rejects(
      () =>
        restoreBackup({
          dbPath,
          filename: "../evil.sqlite",
          actor: owner,
          closeCurrent: () => db.close(),
          reopen: () => openDatabase({ dbPath, seed: false }),
        }),
      (err) => err.statusCode === 400,
    );

    // Reject corrupted file without destroying live DB
    const corruptName = "properworks-backup-corrupt.sqlite";
    writeFileSync(path.join(dir, "backups", corruptName), "NOT_A_SQLITE_FILE");
    await assert.rejects(
      () =>
        restoreBackup({
          dbPath,
          filename: corruptName,
          actor: owner,
          closeCurrent: () => db.close(),
          reopen: () => openDatabase({ dbPath, seed: false }),
        }),
      (err) => err.statusCode === 400,
    );
    // Live DB is still intact after rejected corrupt restore
    assert.equal(
      db
        .prepare("SELECT email FROM users WHERE email = ?")
        .get("owner@properworks.local")?.email,
      "owner@properworks.local",
    );

    // Valid restore brings back deleted user
    const restored = await restoreBackup({
      dbPath,
      filename: snap.filename,
      actor: owner,
      closeCurrent: () => db.close(),
      reopen: () => {
        db = openDatabase({ dbPath, seed: false });
        return db;
      },
    });
    assert.equal(restored.restoredFrom, snap.filename);
    assert.match(
      restored.safetyBackup,
      /^properworks-pre-restore-.*\.sqlite$/u,
    );
    assert.equal(
      db.prepare("SELECT email FROM users WHERE id = ?").get(created.id)?.email,
      created.email,
    );
    const logs = listAuditLogs(db, { limit: 10 });
    assert.equal(
      logs.some((l) => l.action === "backup.restore"),
      true,
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("HTTP /api/os enforces auth cookies, CSRF headers/origin, RBAC, audit logs, backups, and robots disallow", async () => {
  // 1. Unauthenticated /api/os/auth/me -> 401 with no-store + security headers
  const anonMe = await fetch(`${baseUrl}/api/os/auth/me`);
  assert.equal(anonMe.status, 401);
  assert.equal(anonMe.headers.get("cache-control"), "no-store");
  assert.equal(anonMe.headers.get("x-content-type-options"), "nosniff");
  const anonBody = await anonMe.json();
  assert.equal(anonBody.error?.code, "UNAUTHORIZED");

  // 2. Owner login -> 200 with HttpOnly SameSite=Lax cookie
  const ownerLogin = await fetch(`${baseUrl}/api/os/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "owner@properworks.local",
      password: "ProperworksDemo2026!",
    }),
  });
  assert.equal(ownerLogin.status, 200);
  const ownerSetCookie = ownerLogin.headers.get("set-cookie") || "";
  assert.match(ownerSetCookie, /pw_os_session=/u);
  assert.match(ownerSetCookie, /HttpOnly/u);
  assert.match(ownerSetCookie, /SameSite=Lax/u);
  const ownerCookie = extractCookiePair(ownerSetCookie);
  const ownerLoginJson = await ownerLogin.json();
  assert.equal(ownerLoginJson.user?.role, "owner");

  // Authenticated /api/os/auth/me and /api/os/services
  const meRes = await fetch(`${baseUrl}/api/os/auth/me`, {
    headers: { cookie: ownerCookie },
  });
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.user?.email, "owner@properworks.local");
  assert.equal(meJson.permissions.includes("users:manage"), true);

  const svcRes = await fetch(`${baseUrl}/api/os/services`, {
    headers: { cookie: ownerCookie },
  });
  assert.equal(svcRes.status, 200);
  const svcJson = await svcRes.json();
  assert.equal(svcJson.services?.length, 4);

  // 3. CSRF: missing X-Requested-With -> 403 CSRF_REQUIRED
  const noCsrfRes = await fetch(`${baseUrl}/api/os/users`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: ownerCookie,
    },
    body: JSON.stringify({
      email: "nocsrf@properworks.local",
      name: "No Csrf",
      role: "staff",
      password: "PasswordValid123!",
    }),
  });
  assert.equal(noCsrfRes.status, 403);
  const noCsrfJson = await noCsrfRes.json();
  assert.equal(noCsrfJson.error?.code, "CSRF_REQUIRED");

  // 4. CSRF: mismatched Origin -> 403 CSRF_ORIGIN_MISMATCH
  const badOriginRes = await fetch(`${baseUrl}/api/os/users`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: ownerCookie,
      "x-requested-with": "ProperworksOS",
      origin: "https://evil.example",
    },
    body: JSON.stringify({
      email: "badorigin@properworks.local",
      name: "Bad Origin",
      role: "staff",
      password: "PasswordValid123!",
    }),
  });
  assert.equal(badOriginRes.status, 403);
  const badOriginJson = await badOriginRes.json();
  assert.equal(badOriginJson.error?.code, "CSRF_ORIGIN_MISMATCH");

  // 5. Staff role -> 403 FORBIDDEN on POST /api/os/users
  const staffLogin = await fetch(`${baseUrl}/api/os/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "staff@properworks.local",
      password: "ProperworksDemo2026!",
    }),
  });
  assert.equal(staffLogin.status, 200);
  const staffCookie = extractCookiePair(staffLogin.headers.get("set-cookie"));

  const staffCreateRes = await fetch(`${baseUrl}/api/os/users`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: staffCookie,
      "x-requested-with": "ProperworksOS",
    },
    body: JSON.stringify({
      email: "denied@properworks.local",
      name: "Denied",
      role: "technician",
      password: "PasswordValid123!",
    }),
  });
  assert.equal(staffCreateRes.status, 403);
  const staffCreateJson = await staffCreateRes.json();
  assert.equal(staffCreateJson.error?.code, "FORBIDDEN");

  // 6. Owner creates user -> 201, toggles active via PATCH, visible in audit-logs
  const createRes = await fetch(`${baseUrl}/api/os/users`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: ownerCookie,
      "x-requested-with": "ProperworksOS",
    },
    body: JSON.stringify({
      email: "tech2@properworks.local",
      name: "Teknisi Dua",
      role: "technician",
      password: "PasswordValid123!",
    }),
  });
  assert.equal(createRes.status, 201);
  const createdJson = await createRes.json();
  assert.equal(createdJson.user?.email, "tech2@properworks.local");

  const patchRes = await fetch(
    `${baseUrl}/api/os/users/${createdJson.user.id}`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        cookie: ownerCookie,
        "x-requested-with": "ProperworksOS",
      },
      body: JSON.stringify({ active: false }),
    },
  );
  assert.equal(patchRes.status, 200);
  const patchedJson = await patchRes.json();
  assert.equal(patchedJson.user?.active, false);

  const auditRes = await fetch(`${baseUrl}/api/os/audit-logs`, {
    headers: { cookie: ownerCookie },
  });
  assert.equal(auditRes.status, 200);
  const auditJson = await auditRes.json();
  assert.equal(
    auditJson.logs?.some(
      (entry) =>
        entry.action === "user.create" &&
        entry.entity_id === createdJson.user.id,
    ),
    true,
  );

  // 7. Backup create, list, and restore via HTTP
  const bkpCreateRes = await fetch(`${baseUrl}/api/os/backups`, {
    method: "POST",
    headers: {
      cookie: ownerCookie,
      "x-requested-with": "ProperworksOS",
    },
  });
  assert.equal(bkpCreateRes.status, 201);
  const bkpCreateJson = await bkpCreateRes.json();
  assert.match(
    bkpCreateJson.backup?.filename || "",
    /^properworks-backup-.*\.sqlite$/u,
  );

  const bkpListRes = await fetch(`${baseUrl}/api/os/backups`, {
    headers: { cookie: ownerCookie },
  });
  assert.equal(bkpListRes.status, 200);
  const bkpListJson = await bkpListRes.json();
  assert.equal(
    bkpListJson.backups?.some(
      (b) => b.filename === bkpCreateJson.backup.filename,
    ),
    true,
  );

  const restoreRes = await fetch(`${baseUrl}/api/os/backups/restore`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: ownerCookie,
      "x-requested-with": "ProperworksOS",
    },
    body: JSON.stringify({ filename: bkpCreateJson.backup.filename }),
  });
  assert.equal(restoreRes.status, 200);
  const restoreJson = await restoreRes.json();
  assert.equal(restoreJson.restoredFrom, bkpCreateJson.backup.filename);

  // Logout clears session
  const logoutRes = await fetch(`${baseUrl}/api/os/auth/logout`, {
    method: "POST",
    headers: {
      cookie: ownerCookie,
      "x-requested-with": "ProperworksOS",
    },
  });
  assert.equal(logoutRes.status, 200);
  const afterLogoutMe = await fetch(`${baseUrl}/api/os/auth/me`, {
    headers: { cookie: ownerCookie },
  });
  assert.equal(afterLogoutMe.status, 401);

  // 8. robots.txt disallows the staff dashboard and /api/os/
  const robotsRes = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robotsRes.status, 200);
  const robotsText = await robotsRes.text();
  assert.match(robotsText, /^Disallow:\s*\/dashboard\/overview\/$/mu);
  assert.match(robotsText, /^Disallow:\s*\/api\/os\/$/mu);
});

test("POST /api/os/auth/login enforces bounded per-IP rate limiting (429)", async () => {
  const rateCtx = createOsContext({ dbPath: ":memory:", seed: true });
  const handler = createRequestHandler(distDir, { osContext: rateCtx });
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end("Internal Server Error");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address();
    let lastStatus = 401;
    let lastRetryAfter = null;
    for (let i = 0; i < 11; i += 1) {
      const res = await fetch(`http://127.0.0.1:${port}/api/os/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "owner@properworks.local",
          password: "WrongPassword123!",
        }),
      });
      lastStatus = res.status;
      lastRetryAfter = res.headers.get("retry-after");
      await res.json();
    }
    assert.equal(lastStatus, 429);
    assert.ok(Number.parseInt(lastRetryAfter || "0", 10) >= 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rateCtx.close();
  }
});

test("staff dashboard page builds with noindex, zero Swup/video leakage, dist/src/os/ runtime, and does not appear in sitemap.xml", async () => {
  const osRes = await fetch(`${baseUrl}/dashboard/overview/`);
  assert.equal(osRes.status, 200);
  assert.equal(osRes.headers.get("cache-control"), "no-store");
  assert.equal(osRes.headers.get("x-robots-tag"), "noindex, nofollow");
  const html = await osRes.text();
  assert.match(html, /name="robots"\s+content="noindex,\s*nofollow"/u);
  assert.doesNotMatch(html, /data-background-video/u);
  assert.doesNotMatch(html, /id="swup"/u);

  const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
  const xml = await sitemapRes.text();
  assert.doesNotMatch(xml, /\/os\/|\/dashboard\/overview/u);

  assert.equal(existsSync(path.join(distDir, "src", "os", "router.mjs")), true);
  assert.equal(existsSync(path.join(distDir, "src", "os", "db.mjs")), true);
});

test("Review Fix #1: resolveDbPath persists to capsule data/ when serving dist/ from capsule root", () => {
  const savedDbPath = process.env.PW_DB_PATH;
  const savedDataDir = process.env.PW_DATA_DIR;
  unsetEnv("PW_DB_PATH");
  unsetEnv("PW_DATA_DIR");
  try {
    const resolved = resolveDbPath({ rootDir: distDir });
    assert.equal(resolved, path.join(capsuleDir, "data", "properworks.sqlite"));
    assert.equal(path.relative(distDir, resolved).startsWith(".."), true);
  } finally {
    restoreEnv("PW_DB_PATH", savedDbPath);
    restoreEnv("PW_DATA_DIR", savedDataDir);
  }
});

test("Review Fix #2: openDatabase blocks hardcoded demo password when NODE_ENV=production", () => {
  const savedNodeEnv = process.env.NODE_ENV;
  const savedDemoPass = process.env.PW_DEMO_PASSWORD;
  const savedSkipSeed = process.env.PW_SKIP_SEED;
  try {
    process.env.NODE_ENV = "production";
    unsetEnv("PW_DEMO_PASSWORD");
    unsetEnv("PW_SKIP_SEED");

    assert.throws(
      () => openDatabase({ dbPath: ":memory:", seed: true }),
      (err) => err.code === "PROD_DEMO_SEED_BLOCKED",
    );

    process.env.PW_DEMO_PASSWORD = "ProdVerifiedPassword2026!";
    const dbWithPass = openDatabase({ dbPath: ":memory:", seed: true });
    try {
      const login = loginWithPassword(
        dbWithPass,
        "owner@properworks.local",
        "ProdVerifiedPassword2026!",
      );
      assert.equal(login.user.role, "owner");
    } finally {
      dbWithPass.close();
    }

    unsetEnv("PW_DEMO_PASSWORD");
    process.env.PW_SKIP_SEED = "1";
    const dbSkipped = openDatabase({ dbPath: ":memory:", seed: true });
    try {
      const count = dbSkipped.prepare("SELECT COUNT(*) AS n FROM users").get();
      assert.equal(count.n, 0);
    } finally {
      dbSkipped.close();
    }
  } finally {
    restoreEnv("NODE_ENV", savedNodeEnv);
    restoreEnv("PW_DEMO_PASSWORD", savedDemoPass);
    restoreEnv("PW_SKIP_SEED", savedSkipSeed);
  }
});

test("Review Fix #3: restoreBackup locks OsContext against concurrent getDb and rolls back safety copy on failure", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-restore-lock-"));
  const dbPath = path.join(dir, "properworks.sqlite");
  const ctx = createOsContext({ dbPath, seed: true });
  try {
    const db = ctx.getDb();
    const owner = loginWithPassword(
      db,
      "owner@properworks.local",
      "ProperworksDemo2026!",
    ).user;
    const snap = await createBackup(db, dbPath, owner);

    const afterUser = createUser(db, owner, {
      email: "after-snap@properworks.local",
      name: "User Setelah Snapshot",
      role: "staff",
      password: "PasswordValid123!",
    });

    // Lock check during exclusive restore window
    let blockedCode = null;
    await ctx.withRestoreLock(async () => {
      try {
        ctx.getDb();
      } catch (err) {
        blockedCode = err.code;
      }
    });
    assert.equal(blockedCode, "RESTORE_IN_PROGRESS");

    // Simulated reopen failure rolls back safety copy so afterUser survives
    let firstReopen = true;
    await assert.rejects(
      () =>
        restoreBackup({
          dbPath,
          filename: snap.filename,
          actor: owner,
          closeCurrent: () => ctx.close(),
          reopen: () => {
            if (firstReopen) {
              firstReopen = false;
              throw new Error("Simulated disk error during reopen");
            }
            return ctx.reopen();
          },
        }),
      /Simulated disk error/u,
    );

    const recoveredDb = ctx.getDb();
    assert.equal(
      recoveredDb
        .prepare("SELECT email FROM users WHERE id = ?")
        .get(afterUser.id)?.email,
      afterUser.email,
    );
  } finally {
    ctx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Review Fix #4 & #5: vercel.json protects the staff dashboard + blocks dist runtime files and server.js closes OS DB on shutdown", () => {
  const vercel = JSON.parse(
    readFileSync(path.join(capsuleDir, "vercel.json"), "utf8"),
  );
  const redirectSources = new Set(
    (vercel.redirects || []).map((rule) => rule.source),
  );
  for (const blocked of [
    "/src/:path*",
    "/server.js",
    "/package.json",
    "/build-manifest.json",
  ]) {
    assert.equal(
      redirectSources.has(blocked),
      true,
      `vercel.json must block static access to ${blocked}`,
    );
  }

  const osHeaderRules = (vercel.headers || []).filter(
    (rule) =>
      rule.source === "/dashboard/overview" ||
      rule.source === "/dashboard/overview/:path*",
  );
  assert.equal(osHeaderRules.length, 2);
  for (const rule of osHeaderRules) {
    const map = Object.fromEntries(
      rule.headers.map((entry) => [entry.key, entry.value]),
    );
    assert.equal(map["Cache-Control"], "no-store");
    assert.equal(map["X-Robots-Tag"], "noindex, nofollow");
  }

  const serverSource = readFileSync(path.join(capsuleDir, "server.js"), "utf8");
  assert.match(serverSource, /handler\.close/u);
});

test("Review Fix #6: assertCsrf rejects http Origin on https request when behind trusted proxy", async () => {
  const savedTrustProxy = process.env.TRUST_PROXY;
  process.env.TRUST_PROXY = "1";
  const ctx = createOsContext({ dbPath: ":memory:", seed: true });
  const handler = createRequestHandler(distDir, { osContext: ctx });
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end("Internal Server Error");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address();
    const loginRes = await fetch(`http://127.0.0.1:${port}/api/os/auth/login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-proto": "https",
      },
      body: JSON.stringify({
        email: "owner@properworks.local",
        password: "ProperworksDemo2026!",
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));

    const downgradeRes = await fetch(`http://127.0.0.1:${port}/api/os/users`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie,
        "x-requested-with": "ProperworksOS",
        "x-forwarded-proto": "https",
        origin: `http://127.0.0.1:${port}`,
      },
      body: JSON.stringify({
        email: "scheme@properworks.local",
        name: "Scheme Check",
        role: "staff",
        password: "PasswordValid123!",
      }),
    });
    assert.equal(downgradeRes.status, 403);
    const json = await downgradeRes.json();
    assert.equal(json.error?.code, "CSRF_ORIGIN_MISMATCH");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    ctx.close();
    restoreEnv("TRUST_PROXY", savedTrustProxy);
  }
});

test("Review Fix #7: verifyBackupFile rejects SQLite files missing required Phase 1 tables or schema_migrations", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pw-partial-bkp-"));
  const partialPath = path.join(dir, "partial.sqlite");
  try {
    const db = new DatabaseSync(partialPath);
    db.exec("CREATE TABLE users (id TEXT PRIMARY KEY);");
    db.close();
    assert.throws(
      () => verifyBackupFile(partialPath),
      (err) => err.statusCode === 400 && err.code === "INVALID_BACKUP",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Review Fix #8: successful logins do not consume brute-force quota and failed logins are audit-logged without password", async () => {
  const ctx = createOsContext({ dbPath: ":memory:", seed: true });
  const handler = createRequestHandler(distDir, { osContext: ctx });
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end("Internal Server Error");
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address();
    for (let i = 0; i < 12; i += 1) {
      const okRes = await fetch(`http://127.0.0.1:${port}/api/os/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "owner@properworks.local",
          password: "ProperworksDemo2026!",
        }),
      });
      assert.equal(okRes.status, 200, `Expected login #${i + 1} to succeed`);
      await okRes.json();
    }

    const failedRes = await fetch(
      `http://127.0.0.1:${port}/api/os/auth/login`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "owner@properworks.local",
          password: "WrongSecretPassword999!",
        }),
      },
    );
    assert.equal(failedRes.status, 401);
    await failedRes.json();

    const logs = listAuditLogs(ctx.getDb(), { limit: 30 });
    const failLog = logs.find((l) => l.action === "auth.login_failed");
    assert.ok(failLog, "Expected auth.login_failed audit entry");
    assert.doesNotMatch(failLog.metadata_json, /WrongSecretPassword999/u);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    ctx.close();
  }
});

test("Review Fix #9 & #10: session bootstrap keeps user signed in on transient services error and restore skips admin reload after 401", async () => {
  const apiClient = await import("../src/components/overview/api-client.ts");
  assert.equal(typeof apiClient.fetchSessionBootstrap, "function");
  assert.equal(typeof apiClient.runPostRestoreRefresh, "function");
  const fakeUser = {
    id: "u-owner",
    email: "owner@properworks.local",
    name: "Owner",
    role: "owner",
    active: true,
  };
  const bootstrap = await apiClient.fetchSessionBootstrap(async (url) => {
    if (url === "/api/os/auth/me") {
      return { user: fakeUser, permissions: ["dashboard:read"] };
    }
    throw new OsApiError(500, "INTERNAL_ERROR", "Gangguan sementara.");
  });
  assert.equal(bootstrap.authenticated, true);
  assert.equal(bootstrap.user?.id, "u-owner");
  assert.equal(bootstrap.servicesError, "Gangguan sementara.");

  let adminLoaded = false;
  await apiClient.runPostRestoreRefresh(
    async () => false,
    async () => {
      adminLoaded = true;
    },
  );
  assert.equal(adminLoaded, false);

  await apiClient.runPostRestoreRefresh(
    async () => true,
    async () => {
      adminLoaded = true;
    },
  );
  assert.equal(adminLoaded, true);
});

test("production refuses to keep the database in a temporary folder", () => {
  const saved = ["NODE_ENV", "PW_DB_PATH", "PW_DATA_DIR"].map((k) => [
    k,
    process.env[k],
  ]);
  const fakeDist = mkdtempSync(path.join(os.tmpdir(), "pw-dist-"));
  writeFileSync(path.join(fakeDist, "build-manifest.json"), "{}");
  try {
    process.env.NODE_ENV = "production";
    unsetEnv("PW_DB_PATH");
    unsetEnv("PW_DATA_DIR");
    const refused = (err) => err.code === "DATA_DIR_REQUIRED";
    assert.throws(() => resolveDbPath({ rootDir: fakeDist }), refused);
    process.env.PW_DATA_DIR = "   ";
    assert.throws(() => resolveDbPath({ rootDir: fakeDist }), refused);
    process.env.PW_DATA_DIR = "/data";
    assert.equal(
      resolveDbPath({ rootDir: fakeDist }),
      path.join("/data", "properworks.sqlite"),
    );
  } finally {
    for (const [k, v] of saved) restoreEnv(k, v);
    rmSync(fakeDist, { recursive: true, force: true });
  }
});
