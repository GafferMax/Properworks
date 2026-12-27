import { OsError } from "./errors.mjs";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const TIME_RE = /^(\d{2}):(\d{2})$/u;

const wibDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const wibDateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function nowIso() {
  return new Date().toISOString();
}

export function parseWibLocalToIso(dateStr, timeStr = "09:00") {
  if (typeof dateStr !== "string" || typeof timeStr !== "string") {
    throw new OsError(
      400,
      "INVALID_DATETIME",
      "Format tanggal atau jam WIB tidak valid.",
    );
  }
  const dateMatch = DATE_RE.exec(dateStr.trim());
  const timeMatch = TIME_RE.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) {
    throw new OsError(
      400,
      "INVALID_DATETIME",
      "Gunakan format tanggal YYYY-MM-DD dan jam HH:MM (WIB).",
    );
  }

  const year = Number.parseInt(dateMatch[1], 10);
  const month = Number.parseInt(dateMatch[2], 10);
  const day = Number.parseInt(dateMatch[3], 10);
  const hour = Number.parseInt(timeMatch[1], 10);
  const minute = Number.parseInt(timeMatch[2], 10);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    throw new OsError(
      400,
      "INVALID_DATETIME",
      "Nilai tanggal atau jam WIB di luar rentang yang valid.",
    );
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new OsError(
      400,
      "INVALID_DATETIME",
      "Tanggal kalender WIB tidak valid.",
    );
  }

  const parsed = new Date(`${dateStr.trim()}T${timeStr.trim()}:00+07:00`);
  if (Number.isNaN(parsed.getTime())) {
    throw new OsError(400, "INVALID_DATETIME", "Gagal memproses waktu WIB.");
  }
  return parsed.toISOString();
}

export function toWibDateString(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new OsError(400, "INVALID_DATETIME", "Timestamp ISO tidak valid.");
  }
  return wibDateFormatter.format(date);
}

export function formatWibDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new OsError(400, "INVALID_DATETIME", "Timestamp ISO tidak valid.");
  }
  return `${wibDateTimeFormatter.format(date)} WIB`;
}
