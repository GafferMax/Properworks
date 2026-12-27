import { createReadStream } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

import {
  createGuestBooking,
  validateGuestBookingInput,
} from "./os/bookings.mjs";
import { OsError } from "./os/errors.mjs";
import { createOsApiHandler, createOsContext } from "./os/router.mjs";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_FIELD_CHARS = 2000;
const STREAM_THRESHOLD_BYTES = 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const RATE_LIMIT_MAX_BUCKETS = 1000;

export const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
});

const FIELD_LABELS = {
  name: "Nama Lengkap",
  email: "Email",
  phone: "Nomor WhatsApp / Telepon",
  contact_preference: "Kontak Pilihan",
  rental_space: "Pilihan Layanan",
  event_date: "Preferensi Tanggal",
  guest_count: "Jumlah Kendaraan",
  event_desc: "Tipe Mobil & Catatan Kondisi",
};

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const GET_API_FIXTURES = new Map([
  ["/api/weather", "api/weather"],
  ["/api/events", "api/events"],
  ["/api/car-of-the-month", "api/car-of-the-month"],
]);

const PAGE_ROUTES = new Map([
  ["/", "index.html"],
  ["/dashboard", "dashboard/index.html"],
  ["/dashboard/overview", "dashboard/overview/index.html"],
  ["/tentang", "tentang/index.html"],
  ["/layanan", "layanan/index.html"],
  ["/standar-proses", "standar-proses/index.html"],
  ["/paket", "paket/index.html"],
  ["/reservasi", "reservasi/index.html"],
  ["/edukasi", "edukasi/index.html"],
  ["/os", "os/index.html"],
]);

const LEGACY_REDIRECTS = new Map([
  ["/about", "/tentang/"],
  ["/vehicle-amenities", "/layanan/"],
  ["/social-amenities", "/standar-proses/"],
  ["/membership", "/paket/"],
  ["/rent-the-space", "/reservasi/"],
  ["/upcoming-events", "/edukasi/"],
]);

const rateBuckets = new Map();

export function resetRateLimiter() {
  rateBuckets.clear();
}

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
      return forwarded.split(",")[0].trim();
    }
  }
  return req.socket?.remoteAddress || "unknown";
}

function checkRateLimit(req) {
  const now = Date.now();
  const key = getClientKey(req);
  const current = rateBuckets.get(key);

  if (current && now <= current.resetAt) {
    if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((current.resetAt - now) / 1000),
      );
      return { allowed: false, retryAfterSec };
    }
    current.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  if (rateBuckets.size >= RATE_LIMIT_MAX_BUCKETS) {
    for (const [bucketKey, entry] of rateBuckets) {
      if (now > entry.resetAt) rateBuckets.delete(bucketKey);
    }
    while (rateBuckets.size >= RATE_LIMIT_MAX_BUCKETS) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey === undefined) break;
      rateBuckets.delete(oldestKey);
    }
  }

  rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  return { allowed: true, retryAfterSec: 0 };
}

function normalizePathname(rawUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent((rawUrl || "/").split("?")[0]);
  } catch {
    return null;
  }
  if (pathname.includes("\0")) return null;
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.replace(/\/+$/u, "") || "/";
  }
  return pathname || "/";
}

function resolveInsideRoot(rootDir, relativePath) {
  const resolvedRoot = path.resolve(rootDir);
  const candidate = path.resolve(resolvedRoot, relativePath);
  const rel = path.relative(resolvedRoot, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return candidate;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, statusCode, message) {
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/plain; charset=utf-8",
  });
  res.end(message);
}

async function readBodyBuffer(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error("Payload too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseFormFields(buffer, contentType) {
  if (buffer.length > MAX_BODY_BYTES) {
    const error = new Error("Payload too large.");
    error.statusCode = 413;
    throw error;
  }
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("application/json")) {
    const parsed = JSON.parse(buffer.toString("utf8") || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  }
  if (ct.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(buffer.toString("utf8")));
  }
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(
    contentType || "",
  );
  if (ct.includes("multipart/form-data") && boundaryMatch) {
    const boundary = boundaryMatch[1] || boundaryMatch[2];
    const fields = {};
    const raw = buffer.toString("latin1");
    const parts = raw.split(`--${boundary}`);
    for (const part of parts) {
      if (!part || part === "--" || part === "--\r\n") continue;
      const headerEnd = part.indexOf("\r\n\r\n");
      if (headerEnd === -1) continue;
      const headers = part.slice(0, headerEnd);
      const nameMatch = /name="([^"]+)"/i.exec(headers);
      if (!nameMatch) continue;
      let value = part.slice(headerEnd + 4);
      if (value.endsWith("\r\n")) value = value.slice(0, -2);
      fields[nameMatch[1]] = Buffer.from(value, "latin1").toString("utf8");
    }
    return fields;
  }
  return {};
}

function validateRequired(fields, requiredKeys) {
  for (const key of requiredKeys) {
    const value = fields[key];
    const label = FIELD_LABELS[key] || key;
    if (typeof value !== "string" || value.trim().length === 0) {
      return `Mohon lengkapi kolom wajib: ${label}.`;
    }
    if (value.length > MAX_FIELD_CHARS) {
      return `Isian terlalu panjang pada kolom: ${label}.`;
    }
  }
  if (
    typeof fields.email === "string" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(fields.email.trim())
  ) {
    return "Mohon masukkan alamat email yang valid.";
  }
  return null;
}

export async function handleFormPost(req, res, pathname, options = {}) {
  const limit = checkRateLimit(req);
  if (!limit.allowed) {
    return sendJson(
      res,
      429,
      {
        message:
          "Terlalu banyak permintaan. Silakan coba kembali sebentar lagi.",
      },
      { "Retry-After": String(limit.retryAfterSec) },
    );
  }

  let fields;
  try {
    if (
      req.body !== undefined &&
      req.body !== null &&
      typeof req.body === "object" &&
      !Buffer.isBuffer(req.body)
    ) {
      const approxBytes = Buffer.byteLength(JSON.stringify(req.body), "utf8");
      if (approxBytes > MAX_BODY_BYTES) {
        const error = new Error("Payload too large.");
        error.statusCode = 413;
        throw error;
      }
      fields = req.body;
    } else if (Buffer.isBuffer(req.body)) {
      fields = parseFormFields(req.body, req.headers?.["content-type"]);
    } else if (typeof req.body === "string") {
      fields = parseFormFields(
        Buffer.from(req.body, "utf8"),
        req.headers?.["content-type"],
      );
    } else {
      const body = await readBodyBuffer(req);
      fields = parseFormFields(body, req.headers?.["content-type"]);
    }
  } catch (error) {
    if (error && error.statusCode === 413) {
      return sendJson(res, 413, {
        message: "Ukuran data formulir melebihi batas maksimum.",
      });
    }
    return sendJson(res, 400, {
      message: "Format data formulir tidak valid.",
    });
  }

  if (
    typeof fields.secret_field === "string" &&
    fields.secret_field.trim() !== ""
  ) {
    return sendJson(res, 400, { message: "Pengiriman ditolak." });
  }

  if (pathname === "/api/membership-signup-form") {
    const err = validateRequired(fields, [
      "name",
      "email",
      "phone",
      "contact_preference",
    ]);
    if (err) return sendJson(res, 400, { message: err });
    return sendJson(res, 200, {
      message: {
        messageHeader: "Permintaan Konsultasi Diterima",
        messageBody:
          "Terima kasih telah menghubungi Properworks. Tim kami akan menghubungi Anda melalui kontak pilihan untuk membantu memilih layanan yang sesuai.",
      },
    });
  }

  if (pathname === "/api/space-rental-form") {
    const err = validateRequired(fields, [
      "name",
      "email",
      "phone",
      "contact_preference",
      "rental_space",
      "event_date",
      "guest_count",
      "event_desc",
    ]);
    if (err) return sendJson(res, 400, { message: err });
    const bookingInput = {
      name: fields.name,
      phone: fields.phone,
      email: fields.email,
      contactPreference: fields.contact_preference,
      serviceName: fields.rental_space,
      preferredDate: fields.event_date,
      preferredTime: fields.preferred_time,
      vehicleCount: fields.guest_count,
      notes: fields.event_desc,
      referralChannel: fields.referral_channel,
      pickupRequested: fields.pickup_requested,
      deliveryRequested: fields.delivery_requested,
      pickupNotes: fields.pickup_notes,
    };
    try {
      validateGuestBookingInput(bookingInput);
    } catch (error) {
      if (error instanceof OsError) {
        return sendJson(res, error.statusCode, { message: error.message });
      }
      return sendJson(res, 400, {
        message: "Data formulir reservasi tidak valid.",
      });
    }
    if (options.osContext) {
      let booking;
      try {
        booking = createGuestBooking(options.osContext.getDb(), bookingInput);
      } catch (error) {
        if (error instanceof OsError) {
          return sendJson(res, error.statusCode, { message: error.message });
        }
        return sendJson(res, 500, {
          message: "Gagal menyimpan permintaan reservasi. Silakan coba lagi.",
        });
      }
      return sendJson(res, 200, {
        referenceCode: booking.referenceCode,
        message: {
          messageHeader: "Permintaan Reservasi Diterima",
          messageBody: `Permintaan reservasi diterima (Ref: ${booking.referenceCode}, status: pending). Jadwal belum dikonfirmasi oleh Properworks. Staf akan memeriksa kalender workshop dan menghubungi Anda secara manual via WhatsApp/telepon.`,
        },
      });
    }
    return sendJson(res, 200, {
      referenceCode: null,
      message: {
        messageHeader: "Permintaan Reservasi Diterima",
        messageBody:
          "Permintaan reservasi diterima (status: pending). Jadwal belum dikonfirmasi oleh Properworks. Staf akan memeriksa kalender workshop dan menghubungi Anda secara manual via WhatsApp/telepon.",
      },
    });
  }

  return sendJson(res, 404, { message: "Endpoint tidak ditemukan." });
}

function pipeStreamSafely(stream, res) {
  stream.on("error", () => {
    if (!res.headersSent) {
      sendText(res, 500, "Internal Server Error");
    } else {
      res.destroy();
    }
  });
  res.on("close", () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}

async function serveFile(
  req,
  res,
  filePath,
  overrideContentType = null,
  extraHeaders = {},
) {
  let info;
  try {
    info = await lstat(filePath);
  } catch {
    sendText(res, 404, "Not Found");
    return;
  }
  if (!info.isFile() || info.isSymbolicLink()) {
    sendText(res, 404, "Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType =
    overrideContentType || MIME_TYPES[ext] || "application/octet-stream";
  const noCache =
    overrideContentType === "application/json; charset=utf-8" ||
    ext === ".html" ||
    ext === ".xml" ||
    ext === ".txt";
  const cacheControl = noCache ? "no-cache" : "public, max-age=3600";

  if (ext === ".mp4" && req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/u.exec(req.headers.range);
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2]
        ? Math.min(Number.parseInt(match[2], 10), info.size - 1)
        : info.size - 1;
      if (start >= info.size || start > end) {
        res.writeHead(416, {
          ...SECURITY_HEADERS,
          "Content-Range": `bytes */${info.size}`,
        });
        res.end();
        return;
      }
      res.writeHead(206, {
        ...SECURITY_HEADERS,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${info.size}`,
        "Content-Length": end - start + 1,
        "Cache-Control": cacheControl,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      pipeStreamSafely(createReadStream(filePath, { start, end }), res);
      return;
    }
  }

  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": contentType,
    "Content-Length": info.size,
    "Cache-Control": cacheControl,
    ...extraHeaders,
  };
  if (ext === ".mp4") headers["Accept-Ranges"] = "bytes";

  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  if (info.size >= STREAM_THRESHOLD_BYTES || ext === ".mp4") {
    pipeStreamSafely(createReadStream(filePath), res);
    return;
  }
  const data = await readFile(filePath);
  res.end(data);
}

export function createRequestHandler(rootDir, options = {}) {
  const osContext =
    options.osContext ||
    createOsContext({
      dbPath: options.dbPath,
      rootDir,
      seed: options.seed,
      securityHeaders: SECURITY_HEADERS,
    });
  const osApiHandler = createOsApiHandler(osContext);

  async function handleRequest(req, res) {
    const method = (req.method || "GET").toUpperCase();
    const pathname = normalizePathname(req.url || "/");
    if (!pathname) {
      sendText(res, 400, "Bad Request");
      return;
    }

    if (pathname === "/api/os" || pathname.startsWith("/api/os/")) {
      await osApiHandler(req, res, pathname);
      return;
    }

    if (
      method === "POST" &&
      (pathname === "/api/membership-signup-form" ||
        pathname === "/api/space-rental-form")
    ) {
      await handleFormPost(req, res, pathname, { osContext });
      return;
    }

    if (method !== "GET" && method !== "HEAD") {
      sendText(res, 405, "Method Not Allowed");
      return;
    }

    const legacyTarget = LEGACY_REDIRECTS.get(pathname);
    if (legacyTarget) {
      res.writeHead(301, {
        ...SECURITY_HEADERS,
        Location: legacyTarget,
        "Cache-Control": "public, max-age=86400",
      });
      res.end();
      return;
    }

    const apiFixture = GET_API_FIXTURES.get(pathname);
    if (apiFixture) {
      const target = resolveInsideRoot(rootDir, apiFixture);
      if (!target) {
        sendText(res, 403, "Forbidden");
        return;
      }
      await serveFile(req, res, target, "application/json; charset=utf-8");
      return;
    }

    const pageRelative = PAGE_ROUTES.get(pathname);
    if (pageRelative) {
      const target = resolveInsideRoot(rootDir, pageRelative);
      if (!target) {
        sendText(res, 403, "Forbidden");
        return;
      }
      const pageHeaders =
        pathname === "/os" || pathname === "/dashboard/overview"
          ? {
              "Cache-Control": "no-store",
              "X-Robots-Tag": "noindex, nofollow",
            }
          : {};
      await serveFile(
        req,
        res,
        target,
        "text/html; charset=utf-8",
        pageHeaders,
      );
      return;
    }

    const rel = pathname.replace(/^\/+/u, "");
    const allowedStaticPrefix =
      rel === "favicon.svg" ||
      rel === "robots.txt" ||
      rel === "sitemap.xml" ||
      rel.startsWith("_astro/") ||
      rel.startsWith("fonts/") ||
      rel.startsWith("images/") ||
      rel.startsWith("videos/");
    if (!allowedStaticPrefix) {
      sendText(res, 404, "Not Found");
      return;
    }

    const target = resolveInsideRoot(rootDir, rel);
    if (!target) {
      sendText(res, 403, "Forbidden");
      return;
    }

    await serveFile(req, res, target);
  }

  handleRequest.osContext = osContext;
  handleRequest.close = () => osContext.close();
  return handleRequest;
}
