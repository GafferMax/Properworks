import { randomUUID } from "node:crypto";

import { recordAudit } from "./audit.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { hasPermission, requirePermission } from "./rbac.mjs";
import { nowIso } from "./time.mjs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const PHONE_ALLOWED_CHARS_RE = /^\+?[\d\s().-]+$/u;
const PLATE_CLEAN_RE = /^[A-Z0-9]{2,15}$/u;

function escapeLike(value) {
  return value.replace(/[\\%_]/gu, "\\$&");
}

function isUniqueConstraintError(error) {
  return (
    error instanceof Error &&
    /UNIQUE constraint failed/iu.test(error.message || "")
  );
}

export function normalizePhoneId(raw) {
  if (typeof raw !== "string") {
    throw new OsError(
      400,
      "INVALID_PHONE",
      "Nomor telepon/WhatsApp wajib berupa teks yang valid.",
    );
  }
  const trimmed = raw.trim();
  if (!trimmed || !PHONE_ALLOWED_CHARS_RE.test(trimmed)) {
    throw new OsError(
      400,
      "INVALID_PHONE",
      "Format nomor telepon/WhatsApp tidak valid.",
    );
  }
  let digits = trimmed.replace(/\D/gu, "");
  if (digits.startsWith("0062")) {
    digits = `62${digits.slice(4)}`;
  }
  if (digits.startsWith("620")) {
    digits = `62${digits.slice(3)}`;
  } else if (digits.startsWith("0")) {
    digits = `62${digits.slice(1)}`;
  } else if (/^8\d{7,12}$/u.test(digits)) {
    digits = `62${digits}`;
  }
  if (!/^\d{8,15}$/u.test(digits)) {
    throw new OsError(
      400,
      "INVALID_PHONE",
      "Nomor telepon/WhatsApp harus berisi 8–15 digit angka.",
    );
  }
  return digits;
}

export function normalizePlate(raw) {
  if (typeof raw !== "string") {
    throw new OsError(
      400,
      "INVALID_PLATE",
      "Nomor polisi kendaraan wajib diisi.",
    );
  }
  const normalized = raw
    .trim()
    .replace(/[\s-]+/gu, "")
    .toUpperCase();
  if (!PLATE_CLEAN_RE.test(normalized)) {
    throw new OsError(
      400,
      "INVALID_PLATE",
      "Format nomor polisi tidak valid (contoh: AG 1234 XY).",
    );
  }
  return normalized;
}

function normalizeOptionalEmail(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    throw new OsError(400, "INVALID_EMAIL", "Format email tidak valid.");
  }
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.length > 200 || !EMAIL_RE.test(trimmed)) {
    throw new OsError(400, "INVALID_EMAIL", "Format email tidak valid.");
  }
  return trimmed;
}

function normalizeTextField(
  raw,
  fieldLabel,
  { required = false, maxLen = 120, minLen = 0 } = {},
) {
  if (raw === undefined || raw === null) {
    if (required) {
      throw new OsError(400, "INVALID_INPUT", `${fieldLabel} wajib diisi.`);
    }
    return "";
  }
  if (typeof raw !== "string") {
    throw new OsError(400, "INVALID_INPUT", `${fieldLabel} tidak valid.`);
  }
  const trimmed = raw.trim();
  if (required && !trimmed) {
    throw new OsError(400, "INVALID_INPUT", `${fieldLabel} wajib diisi.`);
  }
  if (trimmed && trimmed.length < minLen) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      `${fieldLabel} minimal ${minLen} karakter.`,
    );
  }
  if (trimmed.length > maxLen) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      `${fieldLabel} maksimal ${maxLen} karakter.`,
    );
  }
  return trimmed;
}

function mapCustomerRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    phone_display: row.phone_display,
    phone_normalized: row.phone_normalized,
    email: row.email ?? null,
    notes: row.notes || "",
    promo_consent: row.promo_consent === 1,
    promo_opt_out: row.promo_opt_out === 1,
    consent_updated_at: row.consent_updated_at ?? null,
    consent_updated_by: row.consent_updated_by ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...(row.vehicle_count !== undefined
      ? { vehicle_count: Number(row.vehicle_count) }
      : {}),
  };
}

function mapVehicleRow(row, includeCustomerPii) {
  const base = {
    id: row.id,
    plate_number: row.plate_number,
    plate_normalized: row.plate_normalized,
    make_model: row.make_model,
    color: row.color || "",
    year: row.year ?? null,
    notes: row.notes || "",
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
  if (!includeCustomerPii) {
    return base;
  }
  return {
    ...base,
    customer_id: row.customer_id,
    ...(row.customer_name !== undefined
      ? { customer_name: row.customer_name }
      : {}),
    ...(row.customer_phone !== undefined
      ? { customer_phone: row.customer_phone }
      : {}),
  };
}

export function listCustomers(db, actor, query = {}) {
  requirePermission(actor, "customers:read");

  const conditions = [];
  const params = [];

  if (query.consentOnly) {
    conditions.push("c.promo_consent = 1 AND c.promo_opt_out = 0");
  }

  const search = typeof query.q === "string" ? query.q.trim() : "";
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    const plateSearch = `%${escapeLike(search.replace(/[\s-]+/gu, "").toUpperCase())}%`;
    const phoneDigits = search.replace(/\D/gu, "");
    const phoneNormSearch = phoneDigits.startsWith("0")
      ? `62${phoneDigits.slice(1)}`
      : phoneDigits;
    if (phoneNormSearch.length >= 3) {
      conditions.push(`(
        c.full_name LIKE ? ESCAPE '\\'
        OR c.phone_display LIKE ? ESCAPE '\\'
        OR c.phone_normalized LIKE ? ESCAPE '\\'
        OR COALESCE(c.email, '') LIKE ? ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM vehicles v
          WHERE v.customer_id = c.id
            AND (v.plate_number LIKE ? ESCAPE '\\' OR v.plate_normalized LIKE ? ESCAPE '\\')
        )
      )`);
      params.push(
        pattern,
        pattern,
        `%${escapeLike(phoneNormSearch)}%`,
        pattern,
        pattern,
        plateSearch,
      );
    } else {
      conditions.push(`(
        c.full_name LIKE ? ESCAPE '\\'
        OR c.phone_display LIKE ? ESCAPE '\\'
        OR COALESCE(c.email, '') LIKE ? ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM vehicles v
          WHERE v.customer_id = c.id
            AND (v.plate_number LIKE ? ESCAPE '\\' OR v.plate_normalized LIKE ? ESCAPE '\\')
        )
      )`);
      params.push(pattern, pattern, pattern, pattern, plateSearch);
    }
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const rows = db
    .prepare(`
      SELECT
        c.*,
        (SELECT COUNT(*) FROM vehicles v WHERE v.customer_id = c.id) AS vehicle_count
      FROM customers c
      ${whereClause}
      ORDER BY c.updated_at DESC, c.full_name ASC
      LIMIT 200
    `)
    .all(...params);

  return rows.map(mapCustomerRow);
}

export function getCustomerDetail(db, actor, customerId) {
  requirePermission(actor, "customers:read");
  if (typeof customerId !== "string" || !customerId.trim()) {
    throw new OsError(400, "INVALID_CUSTOMER_ID", "ID pelanggan tidak valid.");
  }

  const row = db
    .prepare("SELECT * FROM customers WHERE id = ?")
    .get(customerId.trim());
  if (!row) {
    throw new OsError(404, "CUSTOMER_NOT_FOUND", "Pelanggan tidak ditemukan.");
  }

  const vehicles = db
    .prepare(`
      SELECT *
      FROM vehicles
      WHERE customer_id = ?
      ORDER BY created_at DESC
    `)
    .all(row.id)
    .map((v) => mapVehicleRow(v, true));

  const bookings = db
    .prepare(`
      SELECT
        b.id,
        b.reference_code,
        b.source,
        b.status,
        b.vehicle_id,
        v.plate_number,
        v.make_model,
        b.service_id,
        b.service_name,
        b.preferred_start_at,
        b.confirmed_start_at,
        b.estimated_end_at,
        b.staff_notes,
        b.created_at,
        b.updated_at
      FROM bookings b
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      WHERE b.customer_id = ?
      ORDER BY COALESCE(b.confirmed_start_at, b.preferred_start_at) DESC, b.created_at DESC
      LIMIT 100
    `)
    .all(row.id);

  const workOrders = db
    .prepare(`
      SELECT
        wo.id,
        wo.wo_number,
        wo.booking_id,
        wo.vehicle_id,
        v.plate_number,
        v.make_model,
        wo.service_summary,
        wo.status,
        wo.job_approved,
        wo.qc_passed,
        wo.estimated_end_at,
        wo.checked_in_at,
        wo.handed_over_at,
        wo.created_at,
        wo.updated_at
      FROM work_orders wo
      LEFT JOIN vehicles v ON v.id = wo.vehicle_id
      WHERE wo.customer_id = ?
      ORDER BY wo.checked_in_at DESC, wo.created_at DESC
      LIMIT 100
    `)
    .all(row.id)
    .map((wo) => ({
      ...wo,
      job_approved: wo.job_approved === 1,
      qc_passed: wo.qc_passed === 1,
    }));

  return {
    customer: mapCustomerRow(row),
    vehicles,
    bookings,
    workOrders,
  };
}

export function createCustomer(db, actor, input = {}) {
  requirePermission(actor, "customers:write");

  const fullName = normalizeTextField(input.fullName, "Nama pelanggan", {
    required: true,
    minLen: 2,
    maxLen: 120,
  });
  const phoneDisplay = normalizeTextField(
    input.phone,
    "Nomor telepon/WhatsApp",
    {
      required: true,
      maxLen: 40,
    },
  );
  const phoneNormalized = normalizePhoneId(phoneDisplay);
  const email = normalizeOptionalEmail(input.email);
  const notes = normalizeTextField(input.notes, "Catatan pelanggan", {
    maxLen: 1000,
  });

  const promoOptOut = input.promoOptOut === true;
  const promoConsent = promoOptOut ? false : input.promoConsent === true;
  const consentTouched =
    typeof input.promoConsent === "boolean" ||
    typeof input.promoOptOut === "boolean";

  const id = randomUUID();
  const timestamp = nowIso();

  try {
    return withTransaction(db, () => {
      const existing = db
        .prepare("SELECT id FROM customers WHERE phone_normalized = ?")
        .get(phoneNormalized);
      if (existing) {
        throw new OsError(
          409,
          "DUPLICATE_PHONE",
          "Nomor telepon/WhatsApp sudah terdaftar pada pelanggan lain.",
        );
      }

      db.prepare(`
        INSERT INTO customers (
          id, full_name, phone_display, phone_normalized, email, notes,
          promo_consent, promo_opt_out, consent_updated_at, consent_updated_by,
          created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        fullName,
        phoneDisplay,
        phoneNormalized,
        email,
        notes,
        promoConsent ? 1 : 0,
        promoOptOut ? 1 : 0,
        consentTouched ? timestamp : null,
        consentTouched ? actor.id : null,
        timestamp,
        timestamp,
      );

      recordAudit(db, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "customer.create",
        entityType: "customer",
        entityId: id,
        metadata: {
          hasEmail: Boolean(email),
          promoConsent,
          promoOptOut,
        },
      });

      const created = db
        .prepare("SELECT * FROM customers WHERE id = ?")
        .get(id);
      return mapCustomerRow(created);
    });
  } catch (error) {
    if (error instanceof OsError) throw error;
    if (isUniqueConstraintError(error)) {
      throw new OsError(
        409,
        "DUPLICATE_PHONE",
        "Nomor telepon/WhatsApp sudah terdaftar pada pelanggan lain.",
      );
    }
    throw error;
  }
}

export function updateCustomer(db, actor, customerId, patch = {}) {
  requirePermission(actor, "customers:write");
  if (typeof customerId !== "string" || !customerId.trim()) {
    throw new OsError(400, "INVALID_CUSTOMER_ID", "ID pelanggan tidak valid.");
  }

  try {
    return withTransaction(db, () => {
      const existing = db
        .prepare("SELECT * FROM customers WHERE id = ?")
        .get(customerId.trim());
      if (!existing) {
        throw new OsError(
          404,
          "CUSTOMER_NOT_FOUND",
          "Pelanggan tidak ditemukan.",
        );
      }

      const changedFields = [];
      let fullName = existing.full_name;
      let phoneDisplay = existing.phone_display;
      let phoneNormalized = existing.phone_normalized;
      let email = existing.email;
      let notes = existing.notes;

      if (patch.fullName !== undefined) {
        fullName = normalizeTextField(patch.fullName, "Nama pelanggan", {
          required: true,
          minLen: 2,
          maxLen: 120,
        });
        changedFields.push("full_name");
      }

      if (patch.phone !== undefined) {
        phoneDisplay = normalizeTextField(
          patch.phone,
          "Nomor telepon/WhatsApp",
          { required: true, maxLen: 40 },
        );
        phoneNormalized = normalizePhoneId(phoneDisplay);
        if (phoneNormalized !== existing.phone_normalized) {
          const dup = db
            .prepare(
              "SELECT id FROM customers WHERE phone_normalized = ? AND id <> ?",
            )
            .get(phoneNormalized, existing.id);
          if (dup) {
            throw new OsError(
              409,
              "DUPLICATE_PHONE",
              "Nomor telepon/WhatsApp sudah terdaftar pada pelanggan lain.",
            );
          }
        }
        changedFields.push("phone");
      }

      if (patch.email !== undefined) {
        email = normalizeOptionalEmail(patch.email);
        changedFields.push("email");
      }

      if (patch.notes !== undefined) {
        notes = normalizeTextField(patch.notes, "Catatan pelanggan", {
          maxLen: 1000,
        });
        changedFields.push("notes");
      }

      if (changedFields.length === 0) {
        return mapCustomerRow(existing);
      }

      const updatedAt = nowIso();
      db.prepare(`
        UPDATE customers
        SET full_name = ?, phone_display = ?, phone_normalized = ?,
            email = ?, notes = ?, updated_at = ?
        WHERE id = ?
      `).run(
        fullName,
        phoneDisplay,
        phoneNormalized,
        email,
        notes,
        updatedAt,
        existing.id,
      );

      recordAudit(db, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "customer.update",
        entityType: "customer",
        entityId: existing.id,
        metadata: { changedFields },
      });

      const updated = db
        .prepare("SELECT * FROM customers WHERE id = ?")
        .get(existing.id);
      return mapCustomerRow(updated);
    });
  } catch (error) {
    if (error instanceof OsError) throw error;
    if (isUniqueConstraintError(error)) {
      throw new OsError(
        409,
        "DUPLICATE_PHONE",
        "Nomor telepon/WhatsApp sudah terdaftar pada pelanggan lain.",
      );
    }
    throw error;
  }
}

export function updateCustomerConsent(db, actor, customerId, input = {}) {
  requirePermission(actor, "customers:write");
  if (typeof customerId !== "string" || !customerId.trim()) {
    throw new OsError(400, "INVALID_CUSTOMER_ID", "ID pelanggan tidak valid.");
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM customers WHERE id = ?")
      .get(customerId.trim());
    if (!existing) {
      throw new OsError(
        404,
        "CUSTOMER_NOT_FOUND",
        "Pelanggan tidak ditemukan.",
      );
    }

    let nextOptOut = existing.promo_opt_out === 1;
    let nextConsent = existing.promo_consent === 1;

    if (input.promoOptOut === true) {
      nextOptOut = true;
      nextConsent = false;
    } else if (input.promoOptOut === false) {
      nextOptOut = false;
      if (typeof input.promoConsent === "boolean") {
        nextConsent = input.promoConsent;
      }
    } else if (nextOptOut) {
      // Sticky opt-out: require explicit promoOptOut: false to lift opt-out.
      nextConsent = false;
    } else if (typeof input.promoConsent === "boolean") {
      nextConsent = input.promoConsent;
    }

    const timestamp = nowIso();
    db.prepare(`
      UPDATE customers
      SET promo_consent = ?, promo_opt_out = ?,
          consent_updated_at = ?, consent_updated_by = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextConsent ? 1 : 0,
      nextOptOut ? 1 : 0,
      timestamp,
      actor.id,
      timestamp,
      existing.id,
    );

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "customer.consent_update",
      entityType: "customer",
      entityId: existing.id,
      metadata: {
        previousConsent: existing.promo_consent === 1,
        previousOptOut: existing.promo_opt_out === 1,
        promoConsent: nextConsent,
        promoOptOut: nextOptOut,
      },
    });

    const updated = db
      .prepare("SELECT * FROM customers WHERE id = ?")
      .get(existing.id);
    return mapCustomerRow(updated);
  });
}

export function addVehicle(db, actor, customerId, input = {}) {
  requirePermission(actor, "customers:write");
  if (typeof customerId !== "string" || !customerId.trim()) {
    throw new OsError(400, "INVALID_CUSTOMER_ID", "ID pelanggan tidak valid.");
  }

  const plateDisplay = normalizeTextField(input.plateNumber, "Nomor polisi", {
    required: true,
    maxLen: 24,
  }).toUpperCase();
  const plateNormalized = normalizePlate(plateDisplay);
  const makeModel = normalizeTextField(input.makeModel, "Merek & model mobil", {
    required: true,
    minLen: 2,
    maxLen: 120,
  });
  const color = normalizeTextField(input.color, "Warna kendaraan", {
    maxLen: 60,
  });
  const notes = normalizeTextField(input.notes, "Catatan kendaraan", {
    maxLen: 1000,
  });

  let year = null;
  if (input.year !== undefined && input.year !== null && input.year !== "") {
    const parsedYear = Number.parseInt(String(input.year), 10);
    const maxYear = new Date().getUTCFullYear() + 1;
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < 1900 ||
      parsedYear > maxYear
    ) {
      throw new OsError(
        400,
        "INVALID_VEHICLE_YEAR",
        `Tahun kendaraan harus di antara 1900 dan ${maxYear}.`,
      );
    }
    year = parsedYear;
  }

  const id = randomUUID();
  const timestamp = nowIso();

  try {
    return withTransaction(db, () => {
      const customer = db
        .prepare("SELECT id FROM customers WHERE id = ?")
        .get(customerId.trim());
      if (!customer) {
        throw new OsError(
          404,
          "CUSTOMER_NOT_FOUND",
          "Pelanggan tidak ditemukan.",
        );
      }

      const dup = db
        .prepare("SELECT id FROM vehicles WHERE plate_normalized = ?")
        .get(plateNormalized);
      if (dup) {
        throw new OsError(
          409,
          "DUPLICATE_PLATE",
          "Nomor polisi kendaraan sudah terdaftar.",
        );
      }

      db.prepare(`
        INSERT INTO vehicles (
          id, customer_id, plate_number, plate_normalized,
          make_model, color, year, notes, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        customer.id,
        plateDisplay,
        plateNormalized,
        makeModel,
        color,
        year,
        notes,
        timestamp,
        timestamp,
      );

      recordAudit(db, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "vehicle.create",
        entityType: "vehicle",
        entityId: id,
        metadata: { customerId: customer.id, plateNormalized },
      });

      const created = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(id);
      return mapVehicleRow(created, true);
    });
  } catch (error) {
    if (error instanceof OsError) throw error;
    if (isUniqueConstraintError(error)) {
      throw new OsError(
        409,
        "DUPLICATE_PLATE",
        "Nomor polisi kendaraan sudah terdaftar.",
      );
    }
    throw error;
  }
}

export function listVehicles(db, actor, query = {}) {
  requirePermission(actor, "vehicles:read");

  const includeCustomerPii = hasPermission(actor.role, "customers:read");
  const conditions = [];
  const params = [];

  if (
    includeCustomerPii &&
    typeof query.customerId === "string" &&
    query.customerId.trim()
  ) {
    conditions.push("v.customer_id = ?");
    params.push(query.customerId.trim());
  }

  const search = typeof query.q === "string" ? query.q.trim() : "";
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    const plateSearch = `%${escapeLike(search.replace(/[\s-]+/gu, "").toUpperCase())}%`;
    if (includeCustomerPii) {
      conditions.push(`(
        v.plate_number LIKE ? ESCAPE '\\'
        OR v.plate_normalized LIKE ? ESCAPE '\\'
        OR v.make_model LIKE ? ESCAPE '\\'
        OR c.full_name LIKE ? ESCAPE '\\'
      )`);
      params.push(pattern, plateSearch, pattern, pattern);
    } else {
      conditions.push(`(
        v.plate_number LIKE ? ESCAPE '\\'
        OR v.plate_normalized LIKE ? ESCAPE '\\'
        OR v.make_model LIKE ? ESCAPE '\\'
      )`);
      params.push(pattern, plateSearch, pattern);
    }
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const sql = includeCustomerPii
    ? `
      SELECT
        v.*,
        c.full_name AS customer_name,
        c.phone_display AS customer_phone
      FROM vehicles v
      JOIN customers c ON c.id = v.customer_id
      ${whereClause}
      ORDER BY v.updated_at DESC, v.plate_number ASC
      LIMIT 200
    `
    : `
      SELECT
        v.id,
        v.plate_number,
        v.plate_normalized,
        v.make_model,
        v.color,
        v.year,
        v.notes,
        v.created_at,
        v.updated_at
      FROM vehicles v
      ${whereClause}
      ORDER BY v.updated_at DESC, v.plate_number ASC
      LIMIT 200
    `;

  return db
    .prepare(sql)
    .all(...params)
    .map((row) => mapVehicleRow(row, includeCustomerPii));
}
