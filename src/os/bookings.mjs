import { randomBytes, randomUUID } from "node:crypto";

import { recordAudit } from "./audit.mjs";
import { normalizePhoneId, normalizePlate } from "./customers.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { REFERRAL_CHANNELS } from "./operations-profile.mjs";
import { hasPermission, requirePermission } from "./rbac.mjs";
import { nowIso, parseWibLocalToIso, toWibDateString } from "./time.mjs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const CONTACT_PREFS = new Set(["whatsapp", "phone", "email"]);
const CONTACT_CHANNELS = new Set(["whatsapp", "phone", "in_person"]);
const REFERRAL_CHANNEL_SET = new Set(REFERRAL_CHANNELS);
const BOOKING_STATUSES = new Set([
  "pending",
  "confirmed",
  "declined",
  "rescheduled",
  "cancelled",
  "checked_in",
]);
const OPERATIONAL_STATUSES = Object.freeze([
  "confirmed",
  "rescheduled",
  "checked_in",
]);
const OPERATIONAL_STATUS_SET = new Set(OPERATIONAL_STATUSES);
const SERVICE_NAME_ALIASES = new Map([
  ["ppf", "PW-PPF"],
  ["paint protection film", "PW-PPF"],
  ["paint protection film (ppf)", "PW-PPF"],
  ["detailing & paint correction", "PW-DETAIL"],
  ["detailing", "PW-DETAIL"],
  ["nano ceramic coating", "PW-COAT"],
  ["premium wash", "PW-WASH"],
]);

const ACTION_TO_STATUS = Object.freeze({
  confirm: "confirmed",
  decline: "declined",
  reschedule: "rescheduled",
  cancel: "cancelled",
});

const ALLOWED_TRANSITIONS = Object.freeze({
  pending: new Set(["confirmed", "declined", "rescheduled", "cancelled"]),
  rescheduled: new Set(["confirmed", "declined", "cancelled"]),
  confirmed: new Set(["rescheduled", "cancelled"]),
  declined: new Set(),
  cancelled: new Set(),
  checked_in: new Set(),
});

const wibTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function toWibTimeString(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new OsError(400, "INVALID_DATETIME", "Timestamp ISO tidak valid.");
  }
  const formatted = wibTimeFormatter.format(date);
  return formatted.startsWith("24:") ? `00:${formatted.slice(3)}` : formatted;
}

function normalizeText(
  raw,
  label,
  { required = false, minLen = 0, maxLen = 2000 } = {},
) {
  if (raw === undefined || raw === null) {
    if (required) {
      throw new OsError(400, "INVALID_INPUT", `${label} wajib diisi.`);
    }
    return "";
  }
  if (typeof raw !== "string") {
    throw new OsError(400, "INVALID_INPUT", `${label} tidak valid.`);
  }
  const trimmed = raw.trim();
  if (required && !trimmed) {
    throw new OsError(400, "INVALID_INPUT", `${label} wajib diisi.`);
  }
  if (trimmed && trimmed.length < minLen) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      `${label} minimal ${minLen} karakter.`,
    );
  }
  if (trimmed.length > maxLen) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      `${label} maksimal ${maxLen} karakter.`,
    );
  }
  return trimmed;
}

function generateReferenceCode(db) {
  const dateStamp = toWibDateString(nowIso()).replace(/-/gu, "");
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = randomBytes(2).toString("hex").toUpperCase();
    const candidate = `PW-REQ-${dateStamp}-${suffix}`;
    const existing = db
      .prepare("SELECT id FROM bookings WHERE reference_code = ?")
      .get(candidate);
    if (!existing) return candidate;
  }
  return `PW-REQ-${dateStamp}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

const BOOKING_SOURCES = new Set(["guest_web", "walk_in"]);

// A name comes from the website form, which also lists services the owner has
// switched off. Linking them keeps the right duration, price and QC list.
function matchServiceByName(db, serviceName, serviceId) {
  if (typeof serviceId === "string" && serviceId.trim()) {
    const found = db
      .prepare(
        "SELECT id, name, default_duration_min FROM services WHERE id = ? AND active = 1",
      )
      .get(serviceId.trim());
    if (!found) {
      throw new OsError(404, "SERVICE_NOT_FOUND", "Layanan tidak ditemukan.");
    }
    return found;
  }
  if (typeof serviceName === "string" && serviceName.trim()) {
    const trimmed = serviceName.trim();
    const byExact = db
      .prepare(
        "SELECT id, name, default_duration_min FROM services WHERE LOWER(name) = LOWER(?) ORDER BY active DESC LIMIT 1",
      )
      .get(trimmed);
    if (byExact) return byExact;
    const aliasCode = SERVICE_NAME_ALIASES.get(trimmed.toLowerCase());
    if (aliasCode) {
      return (
        db
          .prepare(
            "SELECT id, name, default_duration_min FROM services WHERE code = ? LIMIT 1",
          )
          .get(aliasCode) || null
      );
    }
  }
  return null;
}

function parseReferralChannel(raw, defaultValue = "direct") {
  if (raw === undefined || raw === null) {
    return defaultValue;
  }
  if (typeof raw !== "string") {
    throw new OsError(
      400,
      "INVALID_REFERRAL_CHANNEL",
      "Sumber info booking tidak valid.",
    );
  }
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return defaultValue;
  }
  if (!REFERRAL_CHANNEL_SET.has(normalized)) {
    throw new OsError(
      400,
      "INVALID_REFERRAL_CHANNEL",
      "Sumber info booking harus direct, whatsapp, sales_dealer, atau repeat.",
    );
  }
  return normalized;
}

function parseOptionalBooleanFlag(raw, label) {
  if (raw === undefined || raw === null) {
    return false;
  }
  if (typeof raw === "boolean") {
    return raw;
  }
  if (typeof raw === "number") {
    if (raw === 1) return true;
    if (raw === 0) return false;
    throw new OsError(400, "INVALID_INPUT", `${label} tidak valid.`);
  }
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (normalized === "" || normalized === "0" || normalized === "false") {
      return false;
    }
    if (normalized === "1" || normalized === "true" || normalized === "on") {
      return true;
    }
    throw new OsError(400, "INVALID_INPUT", `${label} tidak valid.`);
  }
  throw new OsError(400, "INVALID_INPUT", `${label} tidak valid.`);
}

function mapBookingRow(row, includePii) {
  const base = {
    id: row.id,
    reference_code: row.reference_code,
    source: row.source,
    status: row.status,
    vehicle_id: row.vehicle_id ?? null,
    service_id: row.service_id ?? null,
    service_name: row.service_name,
    vehicle_count: row.vehicle_count,
    referral_channel: row.referral_channel || "direct",
    pickup_requested: row.pickup_requested === 1,
    delivery_requested: row.delivery_requested === 1,
    preferred_start_at: row.preferred_start_at,
    confirmed_start_at: row.confirmed_start_at ?? null,
    estimated_end_at: row.estimated_end_at ?? null,
    version: row.version,
    confirmed_at: row.confirmed_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    plate_number: row.plate_number ?? null,
    make_model: row.make_model ?? null,
    vehicle_color: row.vehicle_color ?? null,
  };
  if (!includePii) {
    return base;
  }
  return {
    ...base,
    customer_id: row.customer_id ?? null,
    guest_notes: row.guest_notes || "",
    staff_notes: row.staff_notes || "",
    pickup_notes: row.pickup_notes || "",
    confirmed_by: row.confirmed_by ?? null,
    created_by: row.created_by ?? null,
    guest_name: row.guest_name ?? null,
    guest_phone: row.guest_phone ?? null,
    guest_phone_normalized: row.guest_phone_normalized ?? null,
    guest_email: row.guest_email ?? null,
    contact_preference: row.contact_preference ?? null,
    customer_name: row.customer_name ?? null,
    customer_phone: row.customer_phone ?? null,
    customer_email: row.customer_email ?? null,
    customer_promo_opt_out:
      row.customer_promo_opt_out !== null &&
      row.customer_promo_opt_out !== undefined
        ? row.customer_promo_opt_out === 1
        : null,
  };
}

function selectBookingWithJoins(db, bookingId, includePii = true) {
  if (!includePii) {
    return db
      .prepare(`
        SELECT
          b.id,
          b.reference_code,
          b.source,
          b.status,
          b.vehicle_id,
          b.service_id,
          b.service_name,
          b.vehicle_count,
          b.referral_channel,
          b.pickup_requested,
          b.delivery_requested,
          b.preferred_start_at,
          b.confirmed_start_at,
          b.estimated_end_at,
          b.version,
          b.confirmed_at,
          b.created_at,
          b.updated_at,
          v.plate_number,
          v.make_model,
          v.color AS vehicle_color
        FROM bookings b
        LEFT JOIN vehicles v ON v.id = b.vehicle_id
        WHERE b.id = ?
      `)
      .get(bookingId);
  }
  return db
    .prepare(`
      SELECT
        b.*,
        c.full_name AS customer_name,
        c.phone_display AS customer_phone,
        c.email AS customer_email,
        c.promo_opt_out AS customer_promo_opt_out,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color
      FROM bookings b
      LEFT JOIN customers c ON c.id = b.customer_id
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      WHERE b.id = ?
    `)
    .get(bookingId);
}

export function buildWhatsappClickToChatUrl(phoneNormalized, message = "") {
  if (typeof phoneNormalized !== "string") return null;
  const digits = phoneNormalized.replace(/\D/gu, "");
  if (!/^\d{8,15}$/u.test(digits)) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(String(message || ""))}`;
}

export function validateGuestBookingInput(input = {}, options = {}) {
  const name = normalizeText(input.name, "Nama lengkap", {
    required: true,
    minLen: 2,
    maxLen: 120,
  });
  const phoneDisplay = normalizeText(input.phone, "Nomor WhatsApp / telepon", {
    required: true,
    maxLen: 40,
  });
  const phoneNormalized = normalizePhoneId(phoneDisplay);
  const email = normalizeText(input.email, "Email", {
    required: true,
    maxLen: 200,
  }).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    throw new OsError(
      400,
      "INVALID_EMAIL",
      "Mohon masukkan alamat email yang valid.",
    );
  }

  const contactPreference = normalizeText(
    input.contactPreference,
    "Kontak pilihan",
    { required: true, maxLen: 20 },
  ).toLowerCase();
  if (!CONTACT_PREFS.has(contactPreference)) {
    throw new OsError(
      400,
      "INVALID_CONTACT_PREFERENCE",
      "Kontak pilihan harus whatsapp, phone, atau email.",
    );
  }

  const serviceName = normalizeText(input.serviceName, "Pilihan layanan", {
    required: true,
    minLen: 2,
    maxLen: 120,
  });
  const preferredDate = normalizeText(
    input.preferredDate,
    "Preferensi tanggal",
    { required: true, maxLen: 10 },
  );
  const preferredTime =
    input.preferredTime === undefined || input.preferredTime === null
      ? "09:00"
      : typeof input.preferredTime === "string"
        ? input.preferredTime.trim() || "09:00"
        : (() => {
            throw new OsError(
              400,
              "INVALID_DATETIME",
              "Format jam preferensi WIB tidak valid.",
            );
          })();

  const preferredStartAt = parseWibLocalToIso(preferredDate, preferredTime);
  const todayWib = toWibDateString(nowIso());
  if (
    !options.allowPastForTest &&
    (preferredDate < todayWib || Date.parse(preferredStartAt) < Date.now())
  ) {
    throw new OsError(
      400,
      "PAST_BOOKING_DATE",
      "Tanggal dan jam preferensi reservasi tidak boleh berada di masa lalu (WIB).",
    );
  }

  const rawVehicleCount =
    input.vehicleCount === undefined || input.vehicleCount === ""
      ? 1
      : Number(input.vehicleCount);
  if (
    !Number.isInteger(rawVehicleCount) ||
    rawVehicleCount < 1 ||
    rawVehicleCount > 10
  ) {
    throw new OsError(
      400,
      "INVALID_VEHICLE_COUNT",
      "Jumlah kendaraan harus bilangan bulat antara 1 dan 10.",
    );
  }

  const notes = normalizeText(input.notes, "Tipe mobil & catatan kondisi", {
    required: true,
    maxLen: 2000,
  });
  const referralChannel = parseReferralChannel(input.referralChannel);
  const pickupRequested = parseOptionalBooleanFlag(
    input.pickupRequested,
    "Permintaan pick-up",
  );
  const deliveryRequested = parseOptionalBooleanFlag(
    input.deliveryRequested,
    "Permintaan antar",
  );
  const pickupNotes = normalizeText(
    input.pickupNotes,
    "Catatan lokasi jemput/antar",
    { maxLen: 500 },
  );

  return {
    name,
    phoneDisplay,
    phoneNormalized,
    email,
    contactPreference,
    serviceName,
    preferredStartAt,
    vehicleCount: rawVehicleCount,
    notes,
    referralChannel,
    pickupRequested,
    deliveryRequested,
    pickupNotes,
  };
}

export function createGuestBooking(db, input = {}, options = {}) {
  const validated = validateGuestBookingInput(input, options);
  const matchedService = matchServiceByName(db, validated.serviceName, null);
  const id = randomUUID();
  const timestamp = nowIso();

  return withTransaction(db, () => {
    const referenceCode = generateReferenceCode(db);
    db.prepare(`
      INSERT INTO bookings (
        id, reference_code, source, status,
        customer_id, vehicle_id, service_id, service_name,
        guest_name, guest_phone, guest_phone_normalized, guest_email,
        contact_preference, vehicle_count, guest_notes,
        referral_channel, pickup_requested, delivery_requested, pickup_notes,
        preferred_start_at, confirmed_start_at, estimated_end_at,
        staff_notes, version, confirmed_by, confirmed_at, created_by,
        created_at, updated_at
      )
      VALUES (?, ?, 'guest_web', 'pending', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, '', 1, NULL, NULL, NULL, ?, ?)
    `).run(
      id,
      referenceCode,
      matchedService ? matchedService.id : null,
      validated.serviceName,
      validated.name,
      validated.phoneDisplay,
      validated.phoneNormalized,
      validated.email,
      validated.contactPreference,
      validated.vehicleCount,
      validated.notes,
      validated.referralChannel,
      validated.pickupRequested ? 1 : 0,
      validated.deliveryRequested ? 1 : 0,
      validated.pickupNotes,
      validated.preferredStartAt,
      timestamp,
      timestamp,
    );

    recordAudit(db, {
      actorUserId: null,
      actorRole: "guest",
      action: "booking.guest_created",
      entityType: "booking",
      entityId: id,
      metadata: {
        source: "guest_web",
        referenceCode,
        serviceName: validated.serviceName,
        vehicleCount: validated.vehicleCount,
        referralChannel: validated.referralChannel,
        pickupRequested: validated.pickupRequested,
        deliveryRequested: validated.deliveryRequested,
      },
    });

    return {
      id,
      referenceCode,
      status: "pending",
      preferredStartAt: validated.preferredStartAt,
    };
  });
}

export function createWalkInBooking(db, actor, input = {}) {
  requirePermission(actor, "bookings:write");

  const startDate = normalizeText(input.startDate, "Tanggal mulai", {
    required: true,
    maxLen: 10,
  });
  const startTime = normalizeText(input.startTime, "Jam mulai (WIB)", {
    required: true,
    maxLen: 5,
  });
  const estimatedEndDate = normalizeText(
    input.estimatedEndDate,
    "Tanggal perkiraan selesai",
    { required: true, maxLen: 10 },
  );
  const estimatedEndTime = normalizeText(
    input.estimatedEndTime,
    "Jam perkiraan selesai (WIB)",
    { required: true, maxLen: 5 },
  );
  const confirmedStartAt = parseWibLocalToIso(startDate, startTime);
  const estimatedEndAt = parseWibLocalToIso(estimatedEndDate, estimatedEndTime);
  if (Date.parse(estimatedEndAt) <= Date.parse(confirmedStartAt)) {
    throw new OsError(
      400,
      "INVALID_TIME_RANGE",
      "Perkiraan selesai harus lebih besar daripada waktu mulai.",
    );
  }

  const matchedService = matchServiceByName(
    db,
    input.serviceName,
    input.serviceId,
  );
  const serviceName = normalizeText(
    input.serviceName || matchedService?.name,
    "Layanan",
    { required: true, minLen: 2, maxLen: 120 },
  );
  const staffNotes = normalizeText(input.staffNotes, "Catatan staf", {
    maxLen: 2000,
  });
  const referralChannel = parseReferralChannel(input.referralChannel);
  const pickupRequested = parseOptionalBooleanFlag(
    input.pickupRequested,
    "Permintaan pick-up",
  );
  const deliveryRequested = parseOptionalBooleanFlag(
    input.deliveryRequested,
    "Permintaan antar",
  );
  const pickupNotes = normalizeText(
    input.pickupNotes,
    "Catatan lokasi jemput/antar",
    { maxLen: 500 },
  );

  const timestamp = nowIso();
  const bookingId = randomUUID();

  return withTransaction(db, () => {
    let customerId = null;
    if (typeof input.customerId === "string" && input.customerId.trim()) {
      const found = db
        .prepare("SELECT id FROM customers WHERE id = ?")
        .get(input.customerId.trim());
      if (!found) {
        throw new OsError(
          404,
          "CUSTOMER_NOT_FOUND",
          "Pelanggan tidak ditemukan.",
        );
      }
      customerId = found.id;
    } else if (input.customer && typeof input.customer === "object") {
      const fullName = normalizeText(
        input.customer.fullName,
        "Nama pelanggan",
        {
          required: true,
          minLen: 2,
          maxLen: 120,
        },
      );
      const phoneDisplay = normalizeText(
        input.customer.phone,
        "Nomor telepon/WhatsApp",
        { required: true, maxLen: 40 },
      );
      const phoneNormalized = normalizePhoneId(phoneDisplay);
      const existingCustomer = db
        .prepare(
          "SELECT id, full_name FROM customers WHERE phone_normalized = ?",
        )
        .get(phoneNormalized);
      if (existingCustomer) {
        const sameName =
          existingCustomer.full_name.trim().toLowerCase() ===
          fullName.toLowerCase();
        let vehicleMatchesExistingCustomer = false;
        if (input.vehicle?.plateNumber) {
          try {
            const candidatePlate = normalizePlate(input.vehicle.plateNumber);
            const matchedVehicle = db
              .prepare(
                "SELECT customer_id FROM vehicles WHERE plate_normalized = ?",
              )
              .get(candidatePlate);
            vehicleMatchesExistingCustomer =
              matchedVehicle?.customer_id === existingCustomer.id;
          } catch {
            vehicleMatchesExistingCustomer = false;
          }
        }
        if (
          !sameName &&
          input.confirmReuseCustomer !== true &&
          !vehicleMatchesExistingCustomer
        ) {
          throw new OsError(
            409,
            "PHONE_EXISTS_CONFIRM_REUSE",
            `Nomor telepon sudah terdaftar atas nama "${existingCustomer.full_name}". Konfirmasi penggunaan pelanggan terdaftar untuk melanjutkan.`,
            {
              existingCustomerId: existingCustomer.id,
              existingCustomerName: existingCustomer.full_name,
            },
          );
        }
        customerId = existingCustomer.id;
      } else {
        const emailRaw =
          typeof input.customer.email === "string"
            ? input.customer.email.trim().toLowerCase()
            : "";
        if (emailRaw && !EMAIL_RE.test(emailRaw)) {
          throw new OsError(400, "INVALID_EMAIL", "Format email tidak valid.");
        }
        customerId = randomUUID();
        db.prepare(`
          INSERT INTO customers (
            id, full_name, phone_display, phone_normalized, email, notes,
            promo_consent, promo_opt_out, consent_updated_at, consent_updated_by,
            created_at, updated_at
          )
          VALUES (?, ?, ?, ?, ?, '', 0, 0, NULL, NULL, ?, ?)
        `).run(
          customerId,
          fullName,
          phoneDisplay,
          phoneNormalized,
          emailRaw || null,
          timestamp,
          timestamp,
        );
        recordAudit(db, {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "customer.create",
          entityType: "customer",
          entityId: customerId,
          metadata: { via: "walk_in", hasEmail: Boolean(emailRaw) },
        });
      }
    } else {
      throw new OsError(
        400,
        "CUSTOMER_REQUIRED",
        "Pilih pelanggan atau isi data pelanggan walk-in.",
      );
    }

    let vehicleId = null;
    if (typeof input.vehicleId === "string" && input.vehicleId.trim()) {
      const foundVehicle = db
        .prepare("SELECT id, customer_id FROM vehicles WHERE id = ?")
        .get(input.vehicleId.trim());
      if (!foundVehicle) {
        throw new OsError(
          404,
          "VEHICLE_NOT_FOUND",
          "Kendaraan tidak ditemukan.",
        );
      }
      if (foundVehicle.customer_id !== customerId) {
        throw new OsError(
          400,
          "VEHICLE_CUSTOMER_MISMATCH",
          "Kendaraan tidak terdaftar atas pelanggan yang dipilih.",
        );
      }
      vehicleId = foundVehicle.id;
    } else if (input.vehicle && typeof input.vehicle === "object") {
      const plateDisplay = normalizeText(
        input.vehicle.plateNumber,
        "Nomor polisi",
        { required: true, maxLen: 24 },
      ).toUpperCase();
      const plateNormalized = normalizePlate(plateDisplay);
      const existingVehicle = db
        .prepare(
          "SELECT id, customer_id FROM vehicles WHERE plate_normalized = ?",
        )
        .get(plateNormalized);
      if (existingVehicle) {
        if (existingVehicle.customer_id !== customerId) {
          throw new OsError(
            409,
            "DUPLICATE_PLATE",
            "Nomor polisi kendaraan sudah terdaftar atas pelanggan lain.",
          );
        }
        vehicleId = existingVehicle.id;
      } else {
        const makeModel = normalizeText(
          input.vehicle.makeModel,
          "Merek & model mobil",
          { required: true, minLen: 2, maxLen: 120 },
        );
        const color = normalizeText(input.vehicle.color, "Warna kendaraan", {
          maxLen: 60,
        });
        vehicleId = randomUUID();
        db.prepare(`
          INSERT INTO vehicles (
            id, customer_id, plate_number, plate_normalized,
            make_model, color, year, notes, created_at, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, NULL, '', ?, ?)
        `).run(
          vehicleId,
          customerId,
          plateDisplay,
          plateNormalized,
          makeModel,
          color,
          timestamp,
          timestamp,
        );
        recordAudit(db, {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "vehicle.create",
          entityType: "vehicle",
          entityId: vehicleId,
          metadata: { via: "walk_in", customerId, plateNormalized },
        });
      }
    }

    const referenceCode = generateReferenceCode(db);
    db.prepare(`
      INSERT INTO bookings (
        id, reference_code, source, status,
        customer_id, vehicle_id, service_id, service_name,
        guest_name, guest_phone, guest_phone_normalized, guest_email,
        contact_preference, vehicle_count, guest_notes,
        referral_channel, pickup_requested, delivery_requested, pickup_notes,
        preferred_start_at, confirmed_start_at, estimated_end_at,
        staff_notes, version, confirmed_by, confirmed_at, created_by,
        created_at, updated_at
      )
      VALUES (?, ?, 'walk_in', 'confirmed', ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, 1, '', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    `).run(
      bookingId,
      referenceCode,
      customerId,
      vehicleId,
      matchedService ? matchedService.id : null,
      serviceName,
      referralChannel,
      pickupRequested ? 1 : 0,
      deliveryRequested ? 1 : 0,
      pickupNotes,
      confirmedStartAt,
      confirmedStartAt,
      estimatedEndAt,
      staffNotes,
      actor.id,
      timestamp,
      actor.id,
      timestamp,
      timestamp,
    );

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "booking.walk_in_created",
      entityType: "booking",
      entityId: bookingId,
      metadata: {
        source: "walk_in",
        referenceCode,
        customerId,
        vehicleId,
        referralChannel,
        pickupRequested,
        deliveryRequested,
      },
    });

    return mapBookingRow(selectBookingWithJoins(db, bookingId), true);
  });
}

/** Only people who can answer a request are told that one is waiting. */
export function getPendingBookingCount(db, actor) {
  requirePermission(actor, "bookings:write");
  const row = db
    .prepare("SELECT COUNT(*) AS total FROM bookings WHERE status = 'pending'")
    .get();
  return Number(row.total);
}

export function listBookings(db, actor, filter = {}) {
  requirePermission(actor, "bookings:read");
  const includePii = hasPermission(actor.role, "customers:read");

  const conditions = [];
  const params = [];

  if (!includePii) {
    conditions.push("b.status IN ('confirmed', 'rescheduled', 'checked_in')");
  }

  if (typeof filter.status === "string" && filter.status.trim()) {
    const status = filter.status.trim();
    if (!BOOKING_STATUSES.has(status)) {
      throw new OsError(
        400,
        "INVALID_STATUS",
        "Filter status booking tidak valid.",
      );
    }
    if (!includePii && !OPERATIONAL_STATUS_SET.has(status)) {
      return [];
    }
    conditions.push("b.status = ?");
    params.push(status);
  }

  if (typeof filter.source === "string" && filter.source.trim()) {
    const source = filter.source.trim();
    if (!BOOKING_SOURCES.has(source)) {
      throw new OsError(
        400,
        "INVALID_SOURCE",
        "Filter sumber booking tidak valid.",
      );
    }
    conditions.push("b.source = ?");
    params.push(source);
  }

  const fromDate =
    typeof filter.fromDate === "string" ? filter.fromDate.trim() : "";
  const toDate = typeof filter.toDate === "string" ? filter.toDate.trim() : "";
  if (fromDate || toDate) {
    const fromIso = fromDate ? parseWibLocalToIso(fromDate, "00:00") : null;
    const toIso = toDate
      ? new Date(
          Date.parse(parseWibLocalToIso(toDate, "23:59")) + 59_999,
        ).toISOString()
      : null;
    if (fromIso && toIso && Date.parse(fromIso) > Date.parse(toIso)) {
      throw new OsError(
        400,
        "INVALID_DATE_RANGE",
        "Rentang tanggal filter tidak valid.",
      );
    }
    if (toIso) {
      conditions.push(
        "COALESCE(b.confirmed_start_at, b.preferred_start_at) <= ?",
      );
      params.push(toIso);
    }
    if (fromIso) {
      conditions.push(
        "COALESCE(b.estimated_end_at, strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(b.confirmed_start_at, b.preferred_start_at), '+2 hours')) >= ?",
      );
      params.push(fromIso);
    }
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const sql = includePii
    ? `
      SELECT
        b.*,
        c.full_name AS customer_name,
        c.phone_display AS customer_phone,
        c.email AS customer_email,
        c.promo_opt_out AS customer_promo_opt_out,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color
      FROM bookings b
      LEFT JOIN customers c ON c.id = b.customer_id
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      ${whereClause}
      ORDER BY COALESCE(b.confirmed_start_at, b.preferred_start_at) ASC, b.created_at DESC
      LIMIT 300
    `
    : `
      SELECT
        b.id,
        b.reference_code,
        b.source,
        b.status,
        b.vehicle_id,
        b.service_id,
        b.service_name,
        b.vehicle_count,
        b.referral_channel,
        b.pickup_requested,
        b.delivery_requested,
        b.preferred_start_at,
        b.confirmed_start_at,
        b.estimated_end_at,
        b.version,
        b.confirmed_at,
        b.created_at,
        b.updated_at,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color
      FROM bookings b
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      ${whereClause}
      ORDER BY COALESCE(b.confirmed_start_at, b.preferred_start_at) ASC, b.created_at DESC
      LIMIT 300
    `;

  return db
    .prepare(sql)
    .all(...params)
    .map((row) => mapBookingRow(row, includePii));
}

export function getBookingById(db, actor, bookingId) {
  requirePermission(actor, "bookings:read");
  if (typeof bookingId !== "string" || !bookingId.trim()) {
    throw new OsError(400, "INVALID_BOOKING_ID", "ID booking tidak valid.");
  }
  const includePii = hasPermission(actor.role, "customers:read");
  const row = selectBookingWithJoins(db, bookingId.trim(), includePii);
  if (!row) {
    throw new OsError(404, "BOOKING_NOT_FOUND", "Booking tidak ditemukan.");
  }
  if (!includePii && !OPERATIONAL_STATUS_SET.has(row.status)) {
    throw new OsError(
      403,
      "FORBIDDEN",
      "Peran Anda hanya dapat mengakses jadwal booking yang sudah dikonfirmasi.",
    );
  }

  const booking = mapBookingRow(row, includePii);

  if (!includePii) {
    return {
      booking,
      contactLogs: [],
      whatsappLink: null,
    };
  }

  const contactLogs = db
    .prepare(`
      SELECT
        l.id,
        l.booking_id,
        l.channel,
        l.outcome,
        l.notes,
        l.actor_user_id,
        u.name AS actor_name,
        u.email AS actor_email,
        l.actor_role,
        l.created_at
      FROM booking_contact_logs l
      LEFT JOIN users u ON u.id = l.actor_user_id
      WHERE l.booking_id = ?
      ORDER BY l.created_at DESC, l.rowid DESC
    `)
    .all(row.id);

  let phoneForWa = row.guest_phone_normalized;
  if (!phoneForWa && row.customer_phone) {
    try {
      phoneForWa = normalizePhoneId(row.customer_phone);
    } catch {
      phoneForWa = null;
    }
  }
  const greetingName = row.customer_name || row.guest_name || "Pelanggan";
  const waMessage = `Halo ${greetingName}, terkait permintaan reservasi Properworks (Ref: ${row.reference_code}) untuk layanan ${row.service_name}. Kami menghubungi untuk konfirmasi jadwal secara manual.`;
  const whatsappLink = phoneForWa
    ? buildWhatsappClickToChatUrl(phoneForWa, waMessage)
    : null;

  return {
    booking,
    contactLogs,
    whatsappLink,
  };
}

export function transitionBooking(db, actor, bookingId, input = {}) {
  requirePermission(actor, "bookings:write");
  if (typeof bookingId !== "string" || !bookingId.trim()) {
    throw new OsError(400, "INVALID_BOOKING_ID", "ID booking tidak valid.");
  }
  const action = typeof input.action === "string" ? input.action.trim() : "";
  const nextStatus = ACTION_TO_STATUS[action];
  if (!nextStatus) {
    throw new OsError(
      400,
      "INVALID_ACTION",
      "Aksi transisi booking harus confirm, decline, reschedule, atau cancel.",
    );
  }
  const expectedVersion = Number(input.expectedVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new OsError(
      400,
      "INVALID_VERSION",
      "expectedVersion wajib berupa bilangan bulat positif.",
    );
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM bookings WHERE id = ?")
      .get(bookingId.trim());
    if (!existing) {
      throw new OsError(404, "BOOKING_NOT_FOUND", "Booking tidak ditemukan.");
    }

    if (existing.version !== expectedVersion) {
      throw new OsError(
        409,
        "VERSION_CONFLICT",
        "Booking telah diperbarui oleh staf lain. Muat ulang data terbaru lalu coba kembali.",
      );
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status];
    if (!allowed || !allowed.has(nextStatus)) {
      throw new OsError(
        409,
        "INVALID_STATUS_TRANSITION",
        `Status '${existing.status}' tidak dapat diubah menjadi '${nextStatus}'.`,
      );
    }

    let customerId = existing.customer_id;
    let vehicleId = existing.vehicle_id;
    if (input.customerId === null) {
      customerId = null;
    } else if (
      typeof input.customerId === "string" &&
      input.customerId.trim()
    ) {
      const cust = db
        .prepare("SELECT id FROM customers WHERE id = ?")
        .get(input.customerId.trim());
      if (!cust) {
        throw new OsError(
          404,
          "CUSTOMER_NOT_FOUND",
          "Pelanggan tidak ditemukan.",
        );
      }
      customerId = cust.id;
    }

    if (input.vehicleId === null) {
      vehicleId = null;
    } else if (typeof input.vehicleId === "string" && input.vehicleId.trim()) {
      const veh = db
        .prepare("SELECT id, customer_id FROM vehicles WHERE id = ?")
        .get(input.vehicleId.trim());
      if (!veh) {
        throw new OsError(
          404,
          "VEHICLE_NOT_FOUND",
          "Kendaraan tidak ditemukan.",
        );
      }
      vehicleId = veh.id;
      if (input.customerId === undefined && !customerId) {
        customerId = veh.customer_id;
      }
    }

    if (vehicleId && customerId) {
      const linkedVehicle = db
        .prepare("SELECT customer_id FROM vehicles WHERE id = ?")
        .get(vehicleId);
      if (!linkedVehicle || linkedVehicle.customer_id !== customerId) {
        throw new OsError(
          400,
          "VEHICLE_CUSTOMER_MISMATCH",
          "Kendaraan tidak terdaftar atas pelanggan yang dipilih.",
        );
      }
    }

    let confirmedStartAt = existing.confirmed_start_at;
    let estimatedEndAt = existing.estimated_end_at;
    let confirmedBy = existing.confirmed_by;
    let confirmedAt = existing.confirmed_at;
    const timestamp = nowIso();

    if (action === "confirm" || action === "reschedule") {
      const baseStartIso =
        existing.confirmed_start_at || existing.preferred_start_at;
      const startDate =
        typeof input.confirmedDate === "string" && input.confirmedDate.trim()
          ? input.confirmedDate.trim()
          : toWibDateString(baseStartIso);
      const startTime =
        typeof input.confirmedTime === "string" && input.confirmedTime.trim()
          ? input.confirmedTime.trim()
          : toWibTimeString(baseStartIso);
      confirmedStartAt = parseWibLocalToIso(startDate, startTime);

      if (
        typeof input.estimatedEndDate === "string" &&
        input.estimatedEndDate.trim()
      ) {
        const endTime =
          typeof input.estimatedEndTime === "string" &&
          input.estimatedEndTime.trim()
            ? input.estimatedEndTime.trim()
            : "17:00";
        estimatedEndAt = parseWibLocalToIso(
          input.estimatedEndDate.trim(),
          endTime,
        );
      } else {
        const svc = existing.service_id
          ? db
              .prepare("SELECT default_duration_min FROM services WHERE id = ?")
              .get(existing.service_id)
          : null;
        const durationMin = svc?.default_duration_min || 120;
        estimatedEndAt = new Date(
          Date.parse(confirmedStartAt) + durationMin * 60_000,
        ).toISOString();
      }

      if (Date.parse(estimatedEndAt) <= Date.parse(confirmedStartAt)) {
        throw new OsError(
          400,
          "INVALID_TIME_RANGE",
          "Perkiraan selesai harus lebih besar daripada waktu mulai.",
        );
      }

      if (action === "confirm") {
        confirmedBy = actor.id;
        confirmedAt = timestamp;
      }
    }

    const staffNotes =
      input.staffNotes !== undefined
        ? normalizeText(input.staffNotes, "Catatan staf", { maxLen: 2000 })
        : existing.staff_notes;
    const referralChannel =
      input.referralChannel !== undefined
        ? parseReferralChannel(input.referralChannel, existing.referral_channel)
        : existing.referral_channel;
    const pickupRequested =
      input.pickupRequested !== undefined
        ? parseOptionalBooleanFlag(input.pickupRequested, "Permintaan pick-up")
          ? 1
          : 0
        : existing.pickup_requested;
    const deliveryRequested =
      input.deliveryRequested !== undefined
        ? parseOptionalBooleanFlag(input.deliveryRequested, "Permintaan antar")
          ? 1
          : 0
        : existing.delivery_requested;
    const pickupNotes =
      input.pickupNotes !== undefined
        ? normalizeText(input.pickupNotes, "Catatan lokasi jemput/antar", {
            maxLen: 500,
          })
        : existing.pickup_notes;

    const result = db
      .prepare(`
        UPDATE bookings
        SET
          status = ?,
          customer_id = ?,
          vehicle_id = ?,
          confirmed_start_at = ?,
          estimated_end_at = ?,
          staff_notes = ?,
          referral_channel = ?,
          pickup_requested = ?,
          delivery_requested = ?,
          pickup_notes = ?,
          confirmed_by = ?,
          confirmed_at = ?,
          version = version + 1,
          updated_at = ?
        WHERE id = ? AND version = ?
      `)
      .run(
        nextStatus,
        customerId,
        vehicleId,
        confirmedStartAt,
        estimatedEndAt,
        staffNotes,
        referralChannel,
        pickupRequested,
        deliveryRequested,
        pickupNotes,
        confirmedBy,
        confirmedAt,
        timestamp,
        existing.id,
        expectedVersion,
      );

    if (result.changes === 0) {
      throw new OsError(
        409,
        "VERSION_CONFLICT",
        "Booking telah diperbarui oleh staf lain. Muat ulang data terbaru lalu coba kembali.",
      );
    }

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: `booking.${action}`,
      entityType: "booking",
      entityId: existing.id,
      metadata: {
        fromStatus: existing.status,
        toStatus: nextStatus,
        version: expectedVersion + 1,
      },
    });

    return mapBookingRow(selectBookingWithJoins(db, existing.id), true);
  });
}

export function recordBookingContact(db, actor, bookingId, input = {}) {
  requirePermission(actor, "bookings:write");
  if (typeof bookingId !== "string" || !bookingId.trim()) {
    throw new OsError(400, "INVALID_BOOKING_ID", "ID booking tidak valid.");
  }
  const channel =
    typeof input.channel === "string" ? input.channel.trim().toLowerCase() : "";
  if (!CONTACT_CHANNELS.has(channel)) {
    throw new OsError(
      400,
      "INVALID_CHANNEL",
      "Saluran kontak harus whatsapp, phone, atau in_person.",
    );
  }
  const outcome = normalizeText(input.outcome, "Hasil kontak", {
    required: true,
    minLen: 2,
    maxLen: 160,
  });
  const notes = normalizeText(input.notes, "Catatan kontak", { maxLen: 1000 });

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT id FROM bookings WHERE id = ?")
      .get(bookingId.trim());
    if (!existing) {
      throw new OsError(404, "BOOKING_NOT_FOUND", "Booking tidak ditemukan.");
    }

    const id = randomUUID();
    const createdAt = nowIso();
    db.prepare(`
      INSERT INTO booking_contact_logs (
        id, booking_id, channel, outcome, notes, actor_user_id, actor_role, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      existing.id,
      channel,
      outcome,
      notes,
      actor.id,
      actor.role,
      createdAt,
    );

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "booking.contact_logged",
      entityType: "booking",
      entityId: existing.id,
      metadata: { channel, outcome },
    });

    return {
      id,
      booking_id: existing.id,
      channel,
      outcome,
      notes,
      actor_user_id: actor.id,
      actor_name: actor.name,
      actor_email: actor.email,
      actor_role: actor.role,
      created_at: createdAt,
    };
  });
}

export function getStaffCalendar(db, actor, range = {}) {
  requirePermission(actor, "bookings:read");
  const includePii = hasPermission(actor.role, "customers:read");

  const fromDate = normalizeText(range.fromDate, "Tanggal mulai kalender", {
    required: true,
    maxLen: 10,
  });
  const toDate = normalizeText(range.toDate, "Tanggal akhir kalender", {
    required: true,
    maxLen: 10,
  });
  const fromIso = parseWibLocalToIso(fromDate, "00:00");
  const toEndIso = new Date(
    Date.parse(parseWibLocalToIso(toDate, "23:59")) + 59_999,
  ).toISOString();
  const fromMs = Date.parse(fromIso);
  const toMs = Date.parse(toEndIso);
  if (fromMs > toMs) {
    throw new OsError(
      400,
      "INVALID_DATE_RANGE",
      "Tanggal akhir kalender tidak boleh lebih awal dari tanggal mulai.",
    );
  }

  const statusFilter = includePii
    ? "b.status NOT IN ('declined', 'cancelled')"
    : "b.status IN ('confirmed', 'rescheduled', 'checked_in')";

  const sql = includePii
    ? `
      SELECT
        b.*,
        c.full_name AS customer_name,
        c.phone_display AS customer_phone,
        c.email AS customer_email,
        c.promo_opt_out AS customer_promo_opt_out,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color
      FROM bookings b
      LEFT JOIN customers c ON c.id = b.customer_id
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      WHERE ${statusFilter}
        AND COALESCE(b.confirmed_start_at, b.preferred_start_at) <= ?
        AND COALESCE(b.estimated_end_at, strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(b.confirmed_start_at, b.preferred_start_at), '+2 hours')) >= ?
      ORDER BY COALESCE(b.confirmed_start_at, b.preferred_start_at) ASC
      LIMIT 500
    `
    : `
      SELECT
        b.id,
        b.reference_code,
        b.source,
        b.status,
        b.vehicle_id,
        b.service_id,
        b.service_name,
        b.vehicle_count,
        b.referral_channel,
        b.pickup_requested,
        b.delivery_requested,
        b.preferred_start_at,
        b.confirmed_start_at,
        b.estimated_end_at,
        b.version,
        b.confirmed_at,
        b.created_at,
        b.updated_at,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color
      FROM bookings b
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      WHERE ${statusFilter}
        AND COALESCE(b.confirmed_start_at, b.preferred_start_at) <= ?
        AND COALESCE(b.estimated_end_at, strftime('%Y-%m-%dT%H:%M:%fZ', COALESCE(b.confirmed_start_at, b.preferred_start_at), '+2 hours')) >= ?
      ORDER BY COALESCE(b.confirmed_start_at, b.preferred_start_at) ASC
      LIMIT 500
    `;

  const rows = db.prepare(sql).all(toEndIso, fromIso);

  const windowItems = [];
  for (const row of rows) {
    const startAt = row.confirmed_start_at || row.preferred_start_at;
    const endAt =
      row.estimated_end_at ||
      new Date(Date.parse(startAt) + 2 * 60 * 60 * 1000).toISOString();
    const startMs = Date.parse(startAt);
    const endMs = Date.parse(endAt);
    if (startMs <= toMs && endMs >= fromMs) {
      windowItems.push({ row, startAt, endAt, startMs, endMs });
    }
  }

  const items = windowItems.map((entry, idx) => {
    let overlapCount = 0;
    for (let j = 0; j < windowItems.length; j += 1) {
      if (j === idx) continue;
      const other = windowItems[j];
      if (entry.startMs < other.endMs && entry.endMs > other.startMs) {
        overlapCount += 1;
      }
    }
    const base = mapBookingRow(entry.row, includePii);
    return {
      ...base,
      calendar_start_at: entry.startAt,
      calendar_end_at: entry.endAt,
      isMultiDay:
        toWibDateString(entry.startAt) !== toWibDateString(entry.endAt),
      overlapCount,
    };
  });

  return {
    fromDate,
    toDate,
    items,
  };
}
