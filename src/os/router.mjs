import { listAgentLogs, runAgentChat } from "./agent.mjs";
import { listAuditLogs } from "./audit.mjs";
import {
  SESSION_COOKIE_NAME,
  authenticateSessionToken,
  buildSessionCookie,
  changeOwnPassword,
  createUser,
  listUsers,
  loginWithPassword,
  logoutSessionToken,
  parseCookieHeader,
  resetUserPassword,
  setUserActive,
} from "./auth.mjs";
import { createBackup, listBackups, restoreBackup } from "./backup.mjs";
import {
  createWalkInBooking,
  getBookingById,
  getPendingBookingCount,
  getStaffCalendar,
  listBookings,
  recordBookingContact,
  transitionBooking,
} from "./bookings.mjs";
import {
  addVehicle,
  createCustomer,
  getCustomerDetail,
  listCustomers,
  listVehicles,
  updateCustomer,
  updateCustomerConsent,
} from "./customers.mjs";
import { getDashboardSummary } from "./dashboard.mjs";
import { openDatabase, resolveDbPath } from "./db.mjs";
import { OsError, formatOsError } from "./errors.mjs";
import {
  listCustomerContacts,
  listFollowupCandidates,
  recordCustomerContact,
} from "./followups.mjs";
import {
  finalizeInvoice,
  getInvoiceDetail,
  listInvoices,
  listPayments,
  recordPayment,
  updateDraftInvoice,
  voidInvoice,
  voidPayment,
} from "./invoices.mjs";
import {
  createKnowledge,
  listKnowledge,
  searchKnowledge,
  updateKnowledge,
} from "./knowledge.mjs";
import { logUnexpectedError } from "./log.mjs";
import { getOperationsProfile } from "./operations-profile.mjs";
import { renderInvoicePdfBuffer, renderInvoicePrintHtml } from "./pdf.mjs";
import { getRolePermissions, requirePermission } from "./rbac.mjs";
import { renderServiceRecordHtml } from "./service-record.mjs";
import { listServices, updateService } from "./services.mjs";
import {
  approveWorkOrderJob,
  checkInWorkOrder,
  getWorkOrderById,
  handoverWorkOrder,
  listWorkOrders,
  recordWorkOrderQc,
  updateWorkOrderStatus,
} from "./work-orders.mjs";

const DEFAULT_SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
});

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);
const DEFAULT_MAX_BODY_BYTES = 64 * 1024;
const LOGIN_RATE_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_RATE_MAX_ATTEMPTS = 10;
const LOGIN_RATE_MAX_BUCKETS = 1000;
const AGENT_RATE_WINDOW_MS = 60 * 1000;
const AGENT_RATE_MAX_REQUESTS = 30;
const AGENT_RATE_MAX_BUCKETS = 1000;

function shouldTrustProxy() {
  return process.env.VERCEL === "1" || process.env.TRUST_PROXY === "1";
}

function getClientKey(req) {
  if (shouldTrustProxy()) {
    const vercelForwarded = req.headers?.["x-vercel-forwarded-for"];
    if (typeof vercelForwarded === "string" && vercelForwarded.trim()) {
      return vercelForwarded.split(",")[0].trim();
    }
    const forwarded = req.headers?.["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.trim()) {
      const parts = forwarded
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1];
      }
    }
  }
  return req.socket?.remoteAddress || "unknown";
}

function isSecureRequest(req) {
  if (req.socket?.encrypted) return true;
  if (process.env.VERCEL === "1") return true;
  if (shouldTrustProxy()) {
    const proto = String(req.headers?.["x-forwarded-proto"] || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    return proto === "https";
  }
  return false;
}

function createFailureRateLimiter(windowMs, maxAttempts, maxBuckets) {
  const buckets = new Map();

  function checkAllowed(req) {
    const now = Date.now();
    const key = getClientKey(req);
    const current = buckets.get(key);
    if (current && now <= current.resetAt && current.count >= maxAttempts) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  function recordFailure(req) {
    const now = Date.now();
    const key = getClientKey(req);
    const current = buckets.get(key);
    if (current && now <= current.resetAt) {
      current.count += 1;
      return;
    }

    if (buckets.size >= maxBuckets) {
      for (const [bucketKey, entry] of buckets) {
        if (now > entry.resetAt) buckets.delete(bucketKey);
      }
      while (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }

    buckets.set(key, { count: 1, resetAt: now + windowMs });
  }

  return { checkAllowed, recordFailure };
}

function createKeyedRateLimiter(windowMs, maxRequests, maxBuckets) {
  const buckets = new Map();

  function consume(key) {
    const now = Date.now();
    const safeKey = String(key || "unknown");
    const current = buckets.get(safeKey);
    if (current && now <= current.resetAt) {
      if (current.count >= maxRequests) {
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
        };
      }
      current.count += 1;
      return { allowed: true, retryAfterSec: 0 };
    }

    if (buckets.size >= maxBuckets) {
      for (const [bucketKey, entry] of buckets) {
        if (now > entry.resetAt) buckets.delete(bucketKey);
      }
      while (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }

    buckets.set(safeKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  return { consume };
}

function assertCsrf(req, requireHeader) {
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin.trim()) {
    let parsedOrigin;
    try {
      parsedOrigin = new URL(origin.trim());
    } catch {
      throw new OsError(
        403,
        "CSRF_ORIGIN_MISMATCH",
        "Permintaan lintas-origin ditolak.",
      );
    }
    const host = String(req.headers?.host || "")
      .trim()
      .toLowerCase();
    const expectedProtocol = isSecureRequest(req) ? "https:" : "http:";
    if (
      !host ||
      parsedOrigin.host.toLowerCase() !== host ||
      parsedOrigin.protocol !== expectedProtocol
    ) {
      throw new OsError(
        403,
        "CSRF_ORIGIN_MISMATCH",
        "Permintaan lintas-origin ditolak.",
      );
    }
  }

  if (requireHeader) {
    const requestedWith = req.headers?.["x-requested-with"];
    if (requestedWith !== "ProperworksOS") {
      throw new OsError(
        403,
        "CSRF_REQUIRED",
        "Header keamanan X-Requested-With tidak valid.",
      );
    }
  }
}

export function createOsContext(options = {}) {
  const dbPath = resolveDbPath({
    dbPath: options.dbPath,
    rootDir: options.rootDir,
  });
  const securityHeaders = options.securityHeaders || DEFAULT_SECURITY_HEADERS;
  const routeModules = [];
  let db = null;
  let restoring = false;

  function getDb() {
    if (restoring) {
      throw new OsError(
        503,
        "RESTORE_IN_PROGRESS",
        "Pemulihan database sedang berlangsung. Silakan coba beberapa detik lagi.",
      );
    }
    if (!db) {
      db = openDatabase({
        dbPath,
        rootDir: options.rootDir,
        seed: options.seed,
      });
    }
    return db;
  }

  function close() {
    if (db) {
      try {
        if (dbPath !== ":memory:") {
          db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
        }
      } catch {
        // Ignore checkpoint errors on read-only or closing handles.
      }
      db.close();
      db = null;
    }
  }

  function reopen() {
    close();
    db = openDatabase({
      dbPath,
      rootDir: options.rootDir,
      seed: false,
    });
    return db;
  }

  async function withRestoreLock(fn) {
    if (restoring) {
      throw new OsError(
        503,
        "RESTORE_IN_PROGRESS",
        "Pemulihan database sedang berlangsung. Silakan coba beberapa detik lagi.",
      );
    }
    restoring = true;
    try {
      return await fn();
    } finally {
      restoring = false;
    }
  }

  function sendJson(res, statusCode, payload, extraHeaders = {}) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      ...securityHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Length": Buffer.byteLength(body),
      ...extraHeaders,
    });
    res.end(body);
  }

  function sendRaw(res, statusCode, body, contentType, extraHeaders = {}) {
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
    res.writeHead(statusCode, {
      ...securityHeaders,
      "Content-Type": contentType,
      "Cache-Control": "no-store",
      "Content-Length": buffer.byteLength,
      ...extraHeaders,
    });
    res.end(buffer);
  }

  async function readJsonBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > maxBytes) {
        throw new OsError(
          413,
          "PAYLOAD_TOO_LARGE",
          "Ukuran data permintaan melebihi batas maksimum.",
        );
      }
      chunks.push(chunk);
    }

    const raw = Buffer.concat(chunks).toString("utf8").trim();
    if (!raw) return {};

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new OsError(
        400,
        "INVALID_JSON",
        "Format JSON permintaan tidak valid.",
      );
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new OsError(
        400,
        "INVALID_JSON",
        "Body permintaan harus berupa objek JSON.",
      );
    }

    return parsed;
  }

  function registerRoutes(routes) {
    routeModules.push(...routes);
  }

  return {
    getDb,
    dbPath,
    close,
    reopen,
    withRestoreLock,
    sendJson,
    sendRaw,
    readJsonBody,
    registerRoutes,
    getRegisteredRoutes: () => routeModules,
  };
}

function buildPhase1Routes(loginRateLimiter, passwordRateLimiter) {
  return [
    {
      method: "POST",
      path: "/api/os/auth/login",
      auth: "none",
      csrf: false,
      async handler({ req, res, ctx }) {
        const limit = loginRateLimiter.checkAllowed(req);
        if (!limit.allowed) {
          ctx.sendJson(
            res,
            429,
            {
              error: {
                code: "RATE_LIMITED",
                message:
                  "Terlalu banyak percobaan masuk. Silakan coba beberapa menit lagi.",
              },
            },
            { "Retry-After": String(limit.retryAfterSec) },
          );
          return;
        }
        const body = await ctx.readJsonBody(req);
        let session;
        try {
          session = loginWithPassword(ctx.getDb(), body.email, body.password);
        } catch (err) {
          if (err instanceof OsError && err.statusCode === 401) {
            loginRateLimiter.recordFailure(req);
          }
          throw err;
        }
        const cookie = buildSessionCookie(session.token, {
          secure: isSecureRequest(req),
        });
        ctx.sendJson(
          res,
          200,
          { user: session.user, expiresAt: session.expiresAt },
          { "Set-Cookie": cookie },
        );
      },
    },
    {
      method: "POST",
      path: "/api/os/auth/logout",
      auth: "none",
      csrf: true,
      async handler({ req, res, ctx, rawToken }) {
        if (rawToken) {
          logoutSessionToken(ctx.getDb(), rawToken);
        }
        const clearCookie = buildSessionCookie("", {
          secure: isSecureRequest(req),
          maxAgeSec: 0,
        });
        ctx.sendJson(res, 200, { ok: true }, { "Set-Cookie": clearCookie });
      },
    },
    {
      method: "POST",
      path: "/api/os/auth/password",
      auth: "required",
      csrf: true,
      async handler({ req, res, user, rawToken, ctx }) {
        const limit = passwordRateLimiter.consume(user.id);
        if (!limit.allowed) {
          ctx.sendJson(
            res,
            429,
            {
              error: {
                code: "RATE_LIMITED",
                message:
                  "Terlalu banyak percobaan ganti kata sandi. Silakan coba beberapa menit lagi.",
              },
            },
            { "Retry-After": String(limit.retryAfterSec) },
          );
          return;
        }
        const body = await ctx.readJsonBody(req);
        const result = changeOwnPassword(ctx.getDb(), user, {
          currentPassword: body.currentPassword,
          newPassword: body.newPassword,
          sessionToken: rawToken,
        });
        ctx.sendJson(res, 200, { ok: true, ...result });
      },
    },
    {
      method: "GET",
      path: "/api/os/auth/me",
      auth: "required",
      async handler({ res, user, ctx }) {
        ctx.sendJson(res, 200, {
          user,
          permissions: getRolePermissions(user.role),
        });
      },
    },
    {
      method: "GET",
      path: "/api/os/services",
      auth: "required",
      async handler({ res, ctx }) {
        const services = listServices(ctx.getDb());
        ctx.sendJson(res, 200, { services });
      },
    },
    {
      method: "PATCH",
      pattern: /^\/api\/os\/services\/([^/]+)$/u,
      auth: "required",
      permission: "services:manage",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const serviceId = decodePathId(
          params[0],
          "INVALID_SERVICE_ID",
          "ID layanan",
        );
        const body = await ctx.readJsonBody(req);
        const service = updateService(ctx.getDb(), user, serviceId, body);
        ctx.sendJson(res, 200, { service });
      },
    },
    {
      method: "GET",
      path: "/api/os/users",
      auth: "required",
      permission: "users:manage",
      async handler({ res, ctx }) {
        const users = listUsers(ctx.getDb());
        ctx.sendJson(res, 200, { users });
      },
    },
    {
      method: "POST",
      path: "/api/os/users",
      auth: "required",
      permission: "users:manage",
      csrf: true,
      async handler({ req, res, user, ctx }) {
        const body = await ctx.readJsonBody(req);
        const created = createUser(ctx.getDb(), user, body);
        ctx.sendJson(res, 201, { user: created });
      },
    },
    {
      method: "PATCH",
      pattern: /^\/api\/os\/users\/([^/]+)$/u,
      auth: "required",
      permission: "users:manage",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        let userId;
        try {
          userId = decodeURIComponent(params[0]);
        } catch {
          throw new OsError(400, "INVALID_USER_ID", "ID pengguna tidak valid.");
        }
        const body = await ctx.readJsonBody(req);
        const updated = setUserActive(ctx.getDb(), user, userId, body.active);
        ctx.sendJson(res, 200, { user: updated });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/users\/([^/]+)\/password$/u,
      auth: "required",
      permission: "users:manage",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const userId = decodePathId(
          params[0],
          "INVALID_USER_ID",
          "ID pengguna",
        );
        const body = await ctx.readJsonBody(req);
        const result = resetUserPassword(
          ctx.getDb(),
          user,
          userId,
          body.newPassword,
        );
        ctx.sendJson(res, 200, { ok: true, ...result });
      },
    },
    {
      method: "GET",
      path: "/api/os/audit-logs",
      auth: "required",
      permission: "audit:read",
      async handler({ res, query, ctx }) {
        const limitParam = query.get("limit");
        const logs = listAuditLogs(ctx.getDb(), {
          limit: limitParam ? Number.parseInt(limitParam, 10) : 50,
        });
        ctx.sendJson(res, 200, { logs });
      },
    },
    {
      method: "GET",
      path: "/api/os/backups",
      auth: "required",
      permission: "backup:manage",
      async handler({ res, ctx }) {
        const backups = await listBackups(ctx.dbPath);
        ctx.sendJson(res, 200, { backups });
      },
    },
    {
      method: "POST",
      path: "/api/os/backups",
      auth: "required",
      permission: "backup:manage",
      csrf: true,
      async handler({ res, user, ctx }) {
        const backupResult = await createBackup(ctx.getDb(), ctx.dbPath, user);
        ctx.sendJson(res, 201, { backup: backupResult });
      },
    },
    {
      method: "POST",
      path: "/api/os/backups/restore",
      auth: "required",
      permission: "backup:manage",
      csrf: true,
      async handler({ req, res, user, ctx }) {
        const body = await ctx.readJsonBody(req);
        const restored = await ctx.withRestoreLock(() =>
          restoreBackup({
            dbPath: ctx.dbPath,
            filename: body.filename,
            actor: user,
            closeCurrent: () => ctx.close(),
            reopen: () => ctx.reopen(),
          }),
        );
        ctx.sendJson(res, 200, restored);
      },
    },
  ];
}

function decodePathId(raw, code, label) {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new OsError(400, code, `${label} tidak valid.`);
  }
}

function buildPhase2Routes() {
  return [
    {
      method: "GET",
      path: "/api/os/customers",
      auth: "required",
      permission: "customers:read",
      async handler({ res, user, query, ctx }) {
        const customers = listCustomers(ctx.getDb(), user, {
          q: query.get("q") || "",
          consentOnly:
            query.get("consentOnly") === "1" ||
            query.get("consentOnly") === "true",
        });
        ctx.sendJson(res, 200, { customers });
      },
    },
    {
      method: "POST",
      path: "/api/os/customers",
      auth: "required",
      permission: "customers:write",
      csrf: true,
      async handler({ req, res, user, ctx }) {
        const body = await ctx.readJsonBody(req);
        const customer = createCustomer(ctx.getDb(), user, body);
        ctx.sendJson(res, 201, { customer });
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/customers\/([^/]+)$/u,
      auth: "required",
      permission: "customers:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_CUSTOMER_ID",
          "ID pelanggan",
        );
        const detail = getCustomerDetail(ctx.getDb(), user, id);
        ctx.sendJson(res, 200, detail);
      },
    },
    {
      method: "PATCH",
      pattern: /^\/api\/os\/customers\/([^/]+)$/u,
      auth: "required",
      permission: "customers:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_CUSTOMER_ID",
          "ID pelanggan",
        );
        const body = await ctx.readJsonBody(req);
        const customer = updateCustomer(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { customer });
      },
    },
    {
      method: "PATCH",
      pattern: /^\/api\/os\/customers\/([^/]+)\/consent$/u,
      auth: "required",
      permission: "customers:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_CUSTOMER_ID",
          "ID pelanggan",
        );
        const body = await ctx.readJsonBody(req);
        const customer = updateCustomerConsent(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { customer });
      },
    },
    {
      method: "GET",
      path: "/api/os/followups",
      auth: "required",
      permission: "customers:read",
      async handler({ res, user, ctx }) {
        ctx.sendJson(res, 200, listFollowupCandidates(ctx.getDb(), user));
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/customers\/([^/]+)\/contacts$/u,
      auth: "required",
      permission: "customers:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_CUSTOMER_ID",
          "ID pelanggan",
        );
        const contacts = listCustomerContacts(ctx.getDb(), user, id);
        ctx.sendJson(res, 200, { contacts });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/customers\/([^/]+)\/contacts$/u,
      auth: "required",
      permission: "customers:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_CUSTOMER_ID",
          "ID pelanggan",
        );
        const body = await ctx.readJsonBody(req);
        const contact = recordCustomerContact(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 201, { contact });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/customers\/([^/]+)\/vehicles$/u,
      auth: "required",
      permission: "customers:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_CUSTOMER_ID",
          "ID pelanggan",
        );
        const body = await ctx.readJsonBody(req);
        const vehicle = addVehicle(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 201, { vehicle });
      },
    },
    {
      method: "GET",
      path: "/api/os/vehicles",
      auth: "required",
      permission: "vehicles:read",
      async handler({ res, user, query, ctx }) {
        const vehicles = listVehicles(ctx.getDb(), user, {
          q: query.get("q") || "",
          customerId: query.get("customerId") || "",
        });
        ctx.sendJson(res, 200, { vehicles });
      },
    },
    {
      method: "GET",
      path: "/api/os/bookings",
      auth: "required",
      permission: "bookings:read",
      async handler({ res, user, query, ctx }) {
        const bookings = listBookings(ctx.getDb(), user, {
          status: query.get("status") || "",
          source: query.get("source") || "",
          fromDate: query.get("fromDate") || "",
          toDate: query.get("toDate") || "",
        });
        ctx.sendJson(res, 200, { bookings });
      },
    },
    {
      method: "POST",
      path: "/api/os/bookings/walk-in",
      auth: "required",
      permission: "bookings:write",
      csrf: true,
      async handler({ req, res, user, ctx }) {
        const body = await ctx.readJsonBody(req);
        const booking = createWalkInBooking(ctx.getDb(), user, body);
        ctx.sendJson(res, 201, { booking });
      },
    },
    {
      method: "GET",
      path: "/api/os/bookings/pending-count",
      auth: "required",
      permission: "bookings:write",
      async handler({ res, user, ctx }) {
        const pendingCount = getPendingBookingCount(ctx.getDb(), user);
        ctx.sendJson(res, 200, { pendingCount });
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/bookings\/(?!(?:walk-in|pending-count)$)([^/]+)$/u,
      auth: "required",
      permission: "bookings:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_BOOKING_ID", "ID booking");
        const detail = getBookingById(ctx.getDb(), user, id);
        ctx.sendJson(res, 200, detail);
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/bookings\/([^/]+)\/transition$/u,
      auth: "required",
      permission: "bookings:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_BOOKING_ID", "ID booking");
        const body = await ctx.readJsonBody(req);
        const booking = transitionBooking(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { booking });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/bookings\/([^/]+)\/contacts$/u,
      auth: "required",
      permission: "bookings:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_BOOKING_ID", "ID booking");
        const body = await ctx.readJsonBody(req);
        const contact = recordBookingContact(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 201, { contact });
      },
    },
    {
      method: "GET",
      path: "/api/os/calendar",
      auth: "required",
      permission: "bookings:read",
      async handler({ res, user, query, ctx }) {
        const calendar = getStaffCalendar(ctx.getDb(), user, {
          fromDate: query.get("from") || "",
          toDate: query.get("to") || "",
        });
        ctx.sendJson(res, 200, calendar);
      },
    },
    {
      method: "GET",
      path: "/api/os/operations/profile",
      auth: "required",
      permission: "dashboard:read",
      async handler({ res, user, ctx }) {
        const profile = getOperationsProfile(user);
        ctx.sendJson(res, 200, profile);
      },
    },
  ];
}

function buildPhase3Routes() {
  return [
    {
      method: "GET",
      path: "/api/os/work-orders",
      auth: "required",
      permission: "work_orders:read",
      async handler({ res, user, query, ctx }) {
        const workOrders = listWorkOrders(ctx.getDb(), user, {
          status: query.get("status") || "",
          overdueOnly:
            query.get("overdueOnly") === "1" ||
            query.get("overdueOnly") === "true",
        });
        ctx.sendJson(res, 200, { workOrders });
      },
    },
    {
      method: "POST",
      path: "/api/os/work-orders/check-in",
      auth: "required",
      permission: "work_orders:checkin",
      csrf: true,
      async handler({ req, res, user, ctx }) {
        const body = await ctx.readJsonBody(req);
        const result = checkInWorkOrder(ctx.getDb(), user, body);
        ctx.sendJson(res, result.created ? 201 : 200, result);
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/work-orders\/(?!check-in$)([^/]+)$/u,
      auth: "required",
      permission: "work_orders:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_WORK_ORDER_ID",
          "ID Work Order",
        );
        const detail = getWorkOrderById(ctx.getDb(), user, id);
        ctx.sendJson(res, 200, detail);
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/work-orders\/([^/]+)\/service-record$/u,
      auth: "required",
      permission: "work_orders:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_WORK_ORDER_ID",
          "ID Work Order",
        );
        const html = renderServiceRecordHtml(ctx.getDb(), user, id);
        ctx.sendRaw(res, 200, html, "text/html; charset=utf-8", {
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'",
        });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/work-orders\/([^/]+)\/approve$/u,
      auth: "required",
      permission: "work_orders:checkin",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_WORK_ORDER_ID",
          "ID Work Order",
        );
        const body = await ctx.readJsonBody(req);
        const workOrder = approveWorkOrderJob(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { workOrder });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/work-orders\/([^/]+)\/status$/u,
      auth: "required",
      permission: "work_orders:progress",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_WORK_ORDER_ID",
          "ID Work Order",
        );
        const body = await ctx.readJsonBody(req);
        const workOrder = updateWorkOrderStatus(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { workOrder });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/work-orders\/([^/]+)\/qc$/u,
      auth: "required",
      permission: "work_orders:progress",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_WORK_ORDER_ID",
          "ID Work Order",
        );
        const body = await ctx.readJsonBody(req);
        const workOrder = recordWorkOrderQc(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { workOrder });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/work-orders\/([^/]+)\/handover$/u,
      auth: "required",
      permission: "work_orders:handover",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_WORK_ORDER_ID",
          "ID Work Order",
        );
        const body = await ctx.readJsonBody(req);
        const workOrder = handoverWorkOrder(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { workOrder });
      },
    },
    {
      method: "GET",
      path: "/api/os/invoices",
      auth: "required",
      permission: "invoices:read",
      async handler({ res, user, query, ctx }) {
        const invoices = listInvoices(ctx.getDb(), user, {
          status: query.get("status") || "",
          unpaidOnly:
            query.get("unpaidOnly") === "1" ||
            query.get("unpaidOnly") === "true",
        });
        ctx.sendJson(res, 200, { invoices });
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/invoices\/([^/]+)$/u,
      auth: "required",
      permission: "invoices:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_INVOICE_ID", "ID invoice");
        const detail = getInvoiceDetail(ctx.getDb(), user, id);
        ctx.sendJson(res, 200, detail);
      },
    },
    {
      method: "PUT",
      pattern: /^\/api\/os\/invoices\/([^/]+)\/draft$/u,
      auth: "required",
      permission: "invoices:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_INVOICE_ID", "ID invoice");
        const body = await ctx.readJsonBody(req);
        const detail = updateDraftInvoice(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, detail);
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/invoices\/([^/]+)\/finalize$/u,
      auth: "required",
      permission: "invoices:write",
      csrf: true,
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_INVOICE_ID", "ID invoice");
        const detail = finalizeInvoice(ctx.getDb(), user, id);
        ctx.sendJson(res, 200, detail);
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/invoices\/([^/]+)\/void$/u,
      auth: "required",
      permission: "invoices:void",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_INVOICE_ID", "ID invoice");
        const body = await ctx.readJsonBody(req);
        const result = voidInvoice(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, result);
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/invoices\/([^/]+)\/pdf$/u,
      auth: "required",
      permission: "invoices:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_INVOICE_ID", "ID invoice");
        const detail = getInvoiceDetail(ctx.getDb(), user, id);
        const pdfBuffer = renderInvoicePdfBuffer(detail);
        const safeName = (
          detail.invoice.invoice_number ||
          `draft-${detail.invoice.id.slice(0, 8)}`
        ).replace(/[^a-zA-Z0-9._-]/gu, "-");
        ctx.sendRaw(res, 200, pdfBuffer, "application/pdf", {
          "Content-Disposition": `attachment; filename="${safeName}.pdf"`,
        });
      },
    },
    {
      method: "GET",
      pattern: /^\/api\/os\/invoices\/([^/]+)\/print$/u,
      auth: "required",
      permission: "invoices:read",
      async handler({ res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_INVOICE_ID", "ID invoice");
        const detail = getInvoiceDetail(ctx.getDb(), user, id);
        const html = renderInvoicePrintHtml(detail);
        ctx.sendRaw(res, 200, html, "text/html; charset=utf-8", {
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'",
        });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/invoices\/([^/]+)\/payments$/u,
      auth: "required",
      permission: "payments:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(params[0], "INVALID_INVOICE_ID", "ID invoice");
        const body = await ctx.readJsonBody(req);
        const result = recordPayment(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 201, result);
      },
    },
    {
      method: "GET",
      path: "/api/os/payments",
      auth: "required",
      permission: "payments:read",
      async handler({ res, user, query, ctx }) {
        const payments = listPayments(ctx.getDb(), user, {
          fromDate: query.get("fromDate") || undefined,
          toDate: query.get("toDate") || undefined,
        });
        ctx.sendJson(res, 200, { payments });
      },
    },
    {
      method: "POST",
      pattern: /^\/api\/os\/payments\/([^/]+)\/void$/u,
      auth: "required",
      permission: "payments:void",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_PAYMENT_ID",
          "ID pembayaran",
        );
        const body = await ctx.readJsonBody(req);
        const result = voidPayment(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, result);
      },
    },
  ];
}

function matchRoute(route, pathname) {
  if (route.path) {
    return route.path === pathname ? [] : null;
  }
  if (route.pattern) {
    const match = route.pattern.exec(pathname);
    return match ? match.slice(1) : null;
  }
  return null;
}

function buildPhase4Routes(agentRateLimiter) {
  return [
    {
      method: "GET",
      path: "/api/os/dashboard/summary",
      auth: "required",
      permission: "dashboard:read",
      async handler({ res, user, ctx }) {
        const summary = getDashboardSummary(ctx.getDb(), user);
        ctx.sendJson(res, 200, summary);
      },
    },
    {
      method: "GET",
      path: "/api/os/knowledge",
      auth: "required",
      permission: "knowledge:read",
      async handler({ res, user, query, ctx }) {
        const q = query.get("q") || "";
        const category = query.get("category") || "";
        const activeOnly =
          query.get("activeOnly") === "1" || query.get("activeOnly") === "true";
        const articles = q.trim()
          ? searchKnowledge(ctx.getDb(), user, q, { category })
          : listKnowledge(ctx.getDb(), user, { category, activeOnly });
        ctx.sendJson(res, 200, { articles });
      },
    },
    {
      method: "POST",
      path: "/api/os/knowledge",
      auth: "required",
      permission: "knowledge:write",
      csrf: true,
      async handler({ req, res, user, ctx }) {
        const body = await ctx.readJsonBody(req);
        const article = createKnowledge(ctx.getDb(), user, body);
        ctx.sendJson(res, 201, { article });
      },
    },
    {
      method: "PATCH",
      pattern: /^\/api\/os\/knowledge\/([^/]+)$/u,
      auth: "required",
      permission: "knowledge:write",
      csrf: true,
      async handler({ req, res, user, params, ctx }) {
        const id = decodePathId(
          params[0],
          "INVALID_KNOWLEDGE_ID",
          "ID artikel knowledge",
        );
        const body = await ctx.readJsonBody(req);
        const article = updateKnowledge(ctx.getDb(), user, id, body);
        ctx.sendJson(res, 200, { article });
      },
    },
    {
      method: "POST",
      path: "/api/os/agent/chat",
      auth: "required",
      permission: "agent:use",
      csrf: true,
      async handler({ req, res, user, ctx }) {
        const limit = agentRateLimiter.consume(user.id);
        if (!limit.allowed) {
          ctx.sendJson(
            res,
            429,
            {
              error: {
                code: "RATE_LIMITED",
                message:
                  "Terlalu banyak permintaan ke AI Agent. Tunggu sebentar lalu coba lagi.",
              },
            },
            { "Retry-After": String(limit.retryAfterSec) },
          );
          return;
        }
        const body = await ctx.readJsonBody(req);
        const response = await runAgentChat(ctx.getDb(), user, body);
        ctx.sendJson(res, 200, response);
      },
    },
    {
      method: "GET",
      path: "/api/os/agent/logs",
      auth: "required",
      permission: "audit:read",
      async handler({ res, user, query, ctx }) {
        const limitParam = query.get("limit");
        const logs = listAgentLogs(
          ctx.getDb(),
          user,
          limitParam ? Number.parseInt(limitParam, 10) : 50,
        );
        ctx.sendJson(res, 200, { logs });
      },
    },
  ];
}

export function createOsApiHandler(ctx, extraRoutes = []) {
  const loginRateLimiter = createFailureRateLimiter(
    LOGIN_RATE_WINDOW_MS,
    LOGIN_RATE_MAX_ATTEMPTS,
    LOGIN_RATE_MAX_BUCKETS,
  );
  const passwordRateLimiter = createKeyedRateLimiter(
    LOGIN_RATE_WINDOW_MS,
    LOGIN_RATE_MAX_ATTEMPTS,
    LOGIN_RATE_MAX_BUCKETS,
  );
  const agentRateLimiter = createKeyedRateLimiter(
    AGENT_RATE_WINDOW_MS,
    AGENT_RATE_MAX_REQUESTS,
    AGENT_RATE_MAX_BUCKETS,
  );
  const baseRoutes = [
    ...buildPhase1Routes(loginRateLimiter, passwordRateLimiter),
    ...buildPhase2Routes(),
    ...buildPhase3Routes(),
    ...buildPhase4Routes(agentRateLimiter),
  ];

  return async function handleOsApi(req, res, pathname) {
    if (pathname !== "/api/os" && !pathname.startsWith("/api/os/")) {
      return false;
    }

    const method = (req.method || "GET").toUpperCase();
    const allRoutes = [
      ...baseRoutes,
      ...ctx.getRegisteredRoutes(),
      ...extraRoutes,
    ];

    try {
      const allowedMethods = new Set();
      let matchedRoute = null;
      let matchedParams = [];

      for (const route of allRoutes) {
        const params = matchRoute(route, pathname);
        if (params !== null) {
          allowedMethods.add(route.method);
          if (route.method === method && !matchedRoute) {
            matchedRoute = route;
            matchedParams = params;
          }
        }
      }

      if (!matchedRoute) {
        if (allowedMethods.size > 0) {
          const allow = Array.from(allowedMethods).join(", ");
          ctx.sendJson(
            res,
            405,
            {
              error: {
                code: "METHOD_NOT_ALLOWED",
                message: "Metode HTTP tidak diizinkan untuk endpoint ini.",
              },
            },
            { Allow: allow },
          );
          return true;
        }
        ctx.sendJson(res, 404, {
          error: {
            code: "NOT_FOUND",
            message: "Endpoint OS tidak ditemukan.",
          },
        });
        return true;
      }

      if (MUTATING_METHODS.has(method)) {
        assertCsrf(req, matchedRoute.csrf !== false);
      }

      const cookies = parseCookieHeader(req.headers?.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME] || null;

      let user = null;
      if (matchedRoute.auth === "required") {
        user = authenticateSessionToken(ctx.getDb(), rawToken);
        if (!user) {
          throw new OsError(
            401,
            "UNAUTHORIZED",
            "Sesi tidak valid atau telah berakhir. Silakan masuk kembali.",
          );
        }
      }

      if (matchedRoute.permission) {
        requirePermission(user, matchedRoute.permission);
      }

      const parsedUrl = new URL(req.url || pathname, "http://localhost");
      await matchedRoute.handler({
        req,
        res,
        pathname,
        params: matchedParams,
        query: parsedUrl.searchParams,
        user,
        rawToken,
        ctx,
      });
    } catch (error) {
      logUnexpectedError("os.router", error);
      const formatted = formatOsError(error);
      ctx.sendJson(res, formatted.statusCode, formatted.body);
    }

    return true;
  };
}
