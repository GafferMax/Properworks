import { createReadStream } from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";

const MAX_BODY_BYTES = 64 * 1024;
const ASTRO_IMAGE_EXTS = new Set([".webp", ".jpg", ".jpeg", ".png"]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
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
  ["/about", "about/index.html"],
  ["/dashboard", "dashboard/index.html"],
  ["/membership", "membership/index.html"],
  ["/rent-the-space", "rent-the-space/index.html"],
  ["/social-amenities", "social-amenities/index.html"],
  ["/upcoming-events", "upcoming-events/index.html"],
  ["/vehicle-amenities", "vehicle-amenities/index.html"],
]);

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

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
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
    if (typeof value !== "string" || value.trim().length === 0) {
      return `Missing required field: ${key}.`;
    }
  }
  if (
    typeof fields.email === "string" &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(fields.email.trim())
  ) {
    return "Please enter a valid email address.";
  }
  return null;
}

export async function handleFormPost(req, res, pathname) {
  let fields;
  try {
    if (
      req.body !== undefined &&
      req.body !== null &&
      typeof req.body === "object" &&
      !Buffer.isBuffer(req.body)
    ) {
      fields = req.body;
    } else if (Buffer.isBuffer(req.body)) {
      fields = parseFormFields(req.body, req.headers["content-type"]);
    } else if (typeof req.body === "string") {
      fields = parseFormFields(
        Buffer.from(req.body, "utf8"),
        req.headers["content-type"],
      );
    } else {
      const body = await readBodyBuffer(req);
      fields = parseFormFields(body, req.headers["content-type"]);
    }
  } catch (error) {
    if (error && error.statusCode === 413) {
      return sendJson(res, 413, { message: "Submission payload is too large." });
    }
    return sendJson(res, 400, { message: "Invalid form submission payload." });
  }

  if (typeof fields.secret_field === "string" && fields.secret_field.trim() !== "") {
    return sendJson(res, 400, { message: "Submission rejected." });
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
    return sendJson(res, 200, {
      message: {
        messageHeader: "Permintaan Reservasi Diterima",
        messageBody:
          "Permintaan Anda berstatus pending. Staf Properworks akan memeriksa jadwal workshop dan menghubungi Anda secara manual via WhatsApp/telepon untuk konfirmasi.",
      },
    });
  }

  return sendJson(res, 404, { message: "Endpoint not found." });
}

async function serveFile(req, res, filePath, overrideContentType = null) {
  let info;
  try {
    info = await lstat(filePath);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }
  if (!info.isFile() || info.isSymbolicLink()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType =
    overrideContentType || MIME_TYPES[ext] || "application/octet-stream";
  const noCache =
    overrideContentType === "application/json; charset=utf-8" ||
    ext === ".html" ||
    ext === ".js" ||
    ext === ".css";
  const cacheControl = noCache
    ? "no-cache"
    : "public, max-age=3600";

  if (ext === ".mp4" && req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/u.exec(req.headers.range);
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2]
        ? Math.min(Number.parseInt(match[2], 10), info.size - 1)
        : info.size - 1;
      if (start >= info.size || start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${info.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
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
      createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }

  const headers = {
    "Content-Type": contentType,
    "Content-Length": info.size,
    "Cache-Control": cacheControl,
  };
  if (ext === ".mp4") headers["Accept-Ranges"] = "bytes";

  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const data = await readFile(filePath);
  res.end(data);
}

function astroImageVariantKey(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (!ASTRO_IMAGE_EXTS.has(ext)) return null;
  const stem = filename.slice(0, -ext.length);
  const splitIdx = stem.lastIndexOf("_");
  if (splitIdx <= 0) return null;
  return `${stem.slice(0, splitIdx)}|${ext}`;
}

async function buildAstroImageFallbackMap(rootDir) {
  const astroDir = resolveInsideRoot(rootDir, "_astro");
  const bestByKey = new Map();
  if (!astroDir) return bestByKey;
  let entries;
  try {
    entries = await readdir(astroDir, { withFileTypes: true });
  } catch {
    return bestByKey;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const key = astroImageVariantKey(entry.name);
    if (!key) continue;
    const fullPath = path.join(astroDir, entry.name);
    let info;
    try {
      info = await lstat(fullPath);
    } catch {
      continue;
    }
    if (!info.isFile() || info.isSymbolicLink()) continue;
    const current = bestByKey.get(key);
    if (!current || info.size > current.size) {
      bestByKey.set(key, { path: fullPath, size: info.size });
    }
  }
  return bestByKey;
}

export function createRequestHandler(rootDir) {
  let astroImageFallbacksPromise = null;

  function getAstroImageFallbacks() {
    if (!astroImageFallbacksPromise) {
      astroImageFallbacksPromise = buildAstroImageFallbackMap(rootDir);
    }
    return astroImageFallbacksPromise;
  }

  return async function handleRequest(req, res) {
    const method = (req.method || "GET").toUpperCase();
    const pathname = normalizePathname(req.url || "/");
    if (!pathname) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Bad Request");
      return;
    }

    if (
      method === "POST" &&
      (pathname === "/api/membership-signup-form" ||
        pathname === "/api/space-rental-form")
    ) {
      await handleFormPost(req, res, pathname);
      return;
    }

    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    const apiFixture = GET_API_FIXTURES.get(pathname);
    if (apiFixture) {
      const target = resolveInsideRoot(rootDir, apiFixture);
      if (!target) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      await serveFile(req, res, target, "application/json; charset=utf-8");
      return;
    }

    const pageRelative = PAGE_ROUTES.get(pathname);
    if (pageRelative) {
      const target = resolveInsideRoot(rootDir, pageRelative);
      if (!target) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      await serveFile(req, res, target, "text/html; charset=utf-8");
      return;
    }

    const rel = pathname.replace(/^\/+/u, "");
    const allowedStaticPrefix =
      rel === "favicon.svg" ||
      rel.startsWith("_astro/") ||
      rel.startsWith("fonts/") ||
      rel.startsWith("images/") ||
      rel.startsWith("videos/");
    if (!allowedStaticPrefix) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const target = resolveInsideRoot(rootDir, rel);
    if (!target) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    try {
      const info = await lstat(target);
      if (info.isFile() && !info.isSymbolicLink()) {
        await serveFile(req, res, target);
        return;
      }
    } catch {
      // Exact file absent; fall through to responsive _astro image variant lookup if eligible.
    }

    if (rel.startsWith("_astro/") && !rel.slice("_astro/".length).includes("/")) {
      const key = astroImageVariantKey(rel.slice("_astro/".length));
      if (key) {
        const fallbacks = await getAstroImageFallbacks();
        const match = fallbacks.get(key);
        if (match) {
          await serveFile(req, res, match.path);
          return;
        }
      }
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  };
}
