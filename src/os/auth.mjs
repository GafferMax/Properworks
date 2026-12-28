import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

import { recordAudit } from "./audit.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { ROLES, requirePermission } from "./rbac.mjs";
import { nowIso } from "./time.mjs";

export const SESSION_COOKIE_NAME = "pw_os_session";
export const SESSION_TTL_SEC = 12 * 60 * 60;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const HEX_RE = /^[a-f0-9]+$/iu;
const DUMMY_PASSWORD_HASH =
  "scrypt$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

function toAuthUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    active: row.active === 1,
  };
}

export function hashPassword(plain) {
  if (typeof plain !== "string" || plain.length === 0) {
    throw new OsError(
      400,
      "INVALID_PASSWORD",
      "Kata sandi tidak boleh kosong.",
    );
  }
  const saltHex = randomBytes(16).toString("hex");
  const hashHex = scryptSync(plain, saltHex, 64).toString("hex");
  return `scrypt$${saltHex}$${hashHex}`;
}

export function verifyPassword(plain, stored) {
  if (typeof plain !== "string" || typeof stored !== "string") {
    return false;
  }
  const parts = stored.split("$");
  if (parts.length !== 3) return false;
  const [scheme, saltHex, expectedHex] = parts;
  if (
    scheme !== "scrypt" ||
    !saltHex ||
    expectedHex.length !== 128 ||
    !HEX_RE.test(saltHex) ||
    !HEX_RE.test(expectedHex)
  ) {
    return false;
  }
  const derived = scryptSync(plain, saltHex, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function parseCookieHeader(header) {
  const cookies = {};
  if (typeof header !== "string" || !header.trim()) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function buildSessionCookie(token, options = {}) {
  const maxAgeSec =
    options.maxAgeSec !== undefined
      ? Math.max(0, Math.floor(options.maxAgeSec))
      : SESSION_TTL_SEC;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token || "")}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (maxAgeSec === 0) {
    parts.push("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  }
  if (options.secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function loginWithPassword(db, email, password) {
  if (typeof email !== "string" || typeof password !== "string") {
    throw new OsError(
      400,
      "INVALID_INPUT",
      "Email dan kata sandi wajib diisi.",
    );
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      "Email dan kata sandi wajib diisi.",
    );
  }

  const row = db
    .prepare(
      "SELECT id, email, name, role, password_hash, active FROM users WHERE email = ?",
    )
    .get(normalizedEmail);

  if (!row || row.active !== 1) {
    verifyPassword(password, DUMMY_PASSWORD_HASH);
    recordAudit(db, {
      actorUserId: row?.id ?? null,
      actorRole: row?.role ?? "anonymous",
      action: "auth.login_failed",
      entityType: "auth",
      entityId: normalizedEmail,
      metadata: { reason: !row ? "unknown_user" : "inactive_user" },
    });
    throw new OsError(
      401,
      "INVALID_CREDENTIALS",
      "Email atau kata sandi tidak valid.",
    );
  }

  if (!verifyPassword(password, row.password_hash)) {
    recordAudit(db, {
      actorUserId: row.id,
      actorRole: row.role,
      action: "auth.login_failed",
      entityType: "auth",
      entityId: normalizedEmail,
      metadata: { reason: "invalid_password" },
    });
    throw new OsError(
      401,
      "INVALID_CREDENTIALS",
      "Email atau kata sandi tidak valid.",
    );
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(rawToken);
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SEC * 1000).toISOString();
  const sessionId = randomUUID();

  withTransaction(db, () => {
    db.prepare(
      "DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?",
    ).run(row.id, createdAt);
    db.prepare(`
      INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(sessionId, row.id, tokenHash, expiresAt, createdAt);
    recordAudit(db, {
      actorUserId: row.id,
      actorRole: row.role,
      action: "auth.login",
      entityType: "session",
      entityId: sessionId,
      metadata: { email: row.email },
    });
  });

  return {
    token: rawToken,
    expiresAt,
    user: toAuthUser(row),
  };
}

export function authenticateSessionToken(db, rawToken) {
  if (typeof rawToken !== "string" || !rawToken.trim()) {
    return null;
  }
  const tokenHash = sha256Hex(rawToken.trim());
  const row = db
    .prepare(`
      SELECT
        s.id AS session_id,
        s.expires_at,
        u.id,
        u.email,
        u.name,
        u.role,
        u.active
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash);

  if (!row) return null;
  if (row.active !== 1 || row.expires_at <= nowIso()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(row.session_id);
    return null;
  }

  return toAuthUser(row);
}

export function logoutSessionToken(db, rawToken) {
  if (typeof rawToken !== "string" || !rawToken.trim()) {
    return;
  }
  const tokenHash = sha256Hex(rawToken.trim());
  const existing = db
    .prepare(`
      SELECT s.id AS session_id, u.id AS user_id, u.role
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash);

  withTransaction(db, () => {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    if (existing) {
      recordAudit(db, {
        actorUserId: existing.user_id,
        actorRole: existing.role,
        action: "auth.logout",
        entityType: "session",
        entityId: existing.session_id,
      });
    }
  });
}

export function listUsers(db) {
  const rows = db
    .prepare(`
      SELECT id, email, name, role, active, created_at, updated_at
      FROM users
      ORDER BY created_at ASC, email ASC
    `)
    .all();

  return rows.map((row) => ({
    ...toAuthUser(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

function assertPasswordStrength(password) {
  if (password.length < 10 || password.length > 128) {
    throw new OsError(
      400,
      "WEAK_PASSWORD",
      "Kata sandi minimal 10 karakter (maksimal 128 karakter).",
    );
  }
}

function normalizeUserInput(input) {
  const email =
    typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const role = typeof input?.role === "string" ? input.role.trim() : "";
  const password = typeof input?.password === "string" ? input.password : "";

  if (!email || !EMAIL_RE.test(email) || email.length > 160) {
    throw new OsError(
      400,
      "INVALID_EMAIL",
      "Mohon masukkan alamat email staf yang valid.",
    );
  }
  if (!name || name.length > 120) {
    throw new OsError(
      400,
      "INVALID_NAME",
      "Nama staf wajib diisi (maksimal 120 karakter).",
    );
  }
  if (!ROLES.includes(role)) {
    throw new OsError(
      400,
      "INVALID_ROLE",
      "Peran staf harus salah satu dari: owner, staff, atau technician.",
    );
  }
  assertPasswordStrength(password);

  return { email, name, role, password };
}

/** Shared by createUser and the first-owner command; caller owns the transaction. */
export function insertUser(db, input, actor = null) {
  const { email, name, role, password } = normalizeUserInput(input);

  const duplicate = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(email);
  if (duplicate) {
    throw new OsError(
      409,
      "EMAIL_EXISTS",
      "Email staf tersebut sudah terdaftar.",
    );
  }

  const id = randomUUID();
  const timestamp = nowIso();
  const passwordHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, email, name, role, password_hash, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `).run(id, email, name, role, passwordHash, timestamp, timestamp);

  recordAudit(db, {
    actorUserId: actor?.id ?? null,
    actorRole: actor?.role ?? "system",
    action: "user.create",
    entityType: "user",
    entityId: id,
    metadata: { email, name, role },
  });

  return {
    id,
    email,
    name,
    role,
    active: true,
  };
}

export function createUser(db, actor, input) {
  requirePermission(actor, "users:manage");
  return withTransaction(db, () => insertUser(db, input, actor));
}

export function changeOwnPassword(db, actor, input) {
  const currentPassword =
    typeof input?.currentPassword === "string" ? input.currentPassword : "";
  const newPassword =
    typeof input?.newPassword === "string" ? input.newPassword : "";
  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ? AND active = 1")
    .get(actor?.id ?? "");
  if (!row) {
    throw new OsError(
      401,
      "UNAUTHORIZED",
      "Sesi tidak valid atau telah berakhir. Silakan masuk kembali.",
    );
  }

  // 403 instead of 401: the session is valid, so the UI must not sign out.
  if (!verifyPassword(currentPassword, row.password_hash)) {
    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "user.password_change_failed",
      entityType: "user",
      entityId: actor.id,
    });
    throw new OsError(
      403,
      "INVALID_CURRENT_PASSWORD",
      "Kata sandi saat ini tidak cocok.",
    );
  }
  assertPasswordStrength(newPassword);
  if (newPassword === currentPassword) {
    throw new OsError(
      400,
      "SAME_PASSWORD",
      "Kata sandi baru harus berbeda dari kata sandi saat ini.",
    );
  }

  const passwordHash = hashPassword(newPassword);
  const currentTokenHash = sha256Hex(String(input?.sessionToken ?? ""));
  return withTransaction(db, () => {
    db.prepare(
      "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
    ).run(passwordHash, nowIso(), actor.id);
    const ended = db
      .prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?")
      .run(actor.id, currentTokenHash);
    const endedSessions = Number(ended.changes);
    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "user.password_change",
      entityType: "user",
      entityId: actor.id,
      metadata: { endedSessions },
    });
    return { endedSessions };
  });
}

/** Shared by the owner screen and the server command; the caller checks authority. */
export function replacePassword(db, target, newPassword, actor = null) {
  assertPasswordStrength(newPassword);
  const passwordHash = hashPassword(newPassword);
  return withTransaction(db, () => {
    db.prepare(
      "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
    ).run(passwordHash, nowIso(), target.id);
    const ended = db
      .prepare("DELETE FROM sessions WHERE user_id = ?")
      .run(target.id);
    const endedSessions = Number(ended.changes);
    recordAudit(db, {
      actorUserId: actor?.id ?? null,
      actorRole: actor?.role ?? "system",
      action: "user.password_reset",
      entityType: "user",
      entityId: target.id,
      metadata: { email: target.email, role: target.role, endedSessions },
    });
    return { endedSessions };
  });
}

/** For a person who forgot their password: the owner types a new one. */
export function resetUserPassword(db, actor, userId, newPassword) {
  requirePermission(actor, "users:manage");
  // Otherwise an unattended owner session could skip the current-password check.
  if (actor.id === userId) {
    throw new OsError(
      400,
      "SELF_RESET_FORBIDDEN",
      "Ganti kata sandi Anda sendiri lewat menu Akun Saya.",
    );
  }
  const target = db
    .prepare("SELECT id, email, role FROM users WHERE id = ?")
    .get(userId);
  if (!target) {
    throw new OsError(404, "USER_NOT_FOUND", "Akun staf tidak ditemukan.");
  }
  return replacePassword(
    db,
    target,
    typeof newPassword === "string" ? newPassword : "",
    actor,
  );
}

export function setUserActive(db, actor, userId, active) {
  requirePermission(actor, "users:manage");

  if (typeof userId !== "string" || !userId.trim()) {
    throw new OsError(400, "INVALID_USER_ID", "ID pengguna tidak valid.");
  }
  if (typeof active !== "boolean") {
    throw new OsError(
      400,
      "INVALID_STATUS",
      "Status aktif pengguna harus berupa nilai boolean.",
    );
  }
  if (actor.id === userId && !active) {
    throw new OsError(
      400,
      "SELF_DEACTIVATE_FORBIDDEN",
      "Owner tidak dapat menonaktifkan akun sendiri.",
    );
  }

  const target = db
    .prepare("SELECT id, email, name, role, active FROM users WHERE id = ?")
    .get(userId);
  if (!target) {
    throw new OsError(404, "USER_NOT_FOUND", "Akun staf tidak ditemukan.");
  }

  const timestamp = nowIso();
  withTransaction(db, () => {
    db.prepare("UPDATE users SET active = ?, updated_at = ? WHERE id = ?").run(
      active ? 1 : 0,
      timestamp,
      userId,
    );

    if (!active) {
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    }

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: active ? "user.activate" : "user.deactivate",
      entityType: "user",
      entityId: userId,
      metadata: { email: target.email, role: target.role, active },
    });
  });

  return {
    id: target.id,
    email: target.email,
    name: target.name,
    role: target.role,
    active,
  };
}
