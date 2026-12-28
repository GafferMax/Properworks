import { recordAudit } from "./audit.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { requirePermission } from "./rbac.mjs";
import { nowIso } from "./time.mjs";

const MAX_PRICE_IDR = 1_000_000_000;
const MAX_DURATION_MIN = 30 * 24 * 60;

// Code and name stay fixed: the public reservation form matches services by name.
const EDITABLE_FIELDS = new Set([
  "priceIdr",
  "durationMinutes",
  "priceVerified",
  "active",
]);

function mapServiceRow(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    default_duration_min: row.default_duration_min,
    estimated_price_idr: row.estimated_price_idr,
    price_verified: row.price_verified === 1,
    active: row.active === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function readInteger(value, current, { min, max, code, message }) {
  if (value === undefined) return current;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new OsError(400, code, message);
  }
  return value;
}

function readFlag(value, current, label) {
  if (value === undefined) return current === 1;
  if (typeof value !== "boolean") {
    throw new OsError(
      400,
      "INVALID_FLAG",
      `${label} harus berupa nilai boolean.`,
    );
  }
  return value;
}

export function listServices(db) {
  return db
    .prepare(
      "SELECT * FROM services ORDER BY default_duration_min ASC, code ASC",
    )
    .all()
    .map(mapServiceRow);
}

export function updateService(db, actor, serviceId, patch = {}) {
  requirePermission(actor, "services:manage");
  const keys = Object.keys(patch);
  if (keys.length === 0 || keys.some((key) => !EDITABLE_FIELDS.has(key))) {
    throw new OsError(
      400,
      "INVALID_SERVICE_PATCH",
      "Hanya harga, durasi, status harga, dan status aktif layanan yang dapat diubah.",
    );
  }

  return withTransaction(db, () => {
    const row = db
      .prepare("SELECT * FROM services WHERE id = ?")
      .get(serviceId);
    if (!row) {
      throw new OsError(404, "SERVICE_NOT_FOUND", "Layanan tidak ditemukan.");
    }
    const before = {
      priceIdr: row.estimated_price_idr,
      durationMinutes: row.default_duration_min,
      priceVerified: row.price_verified === 1,
      active: row.active === 1,
    };
    const after = {
      priceIdr: readInteger(patch.priceIdr, before.priceIdr, {
        min: 0,
        max: MAX_PRICE_IDR,
        code: "INVALID_PRICE",
        message: "Harga harus berupa rupiah bulat antara 0 dan 1.000.000.000.",
      }),
      durationMinutes: readInteger(
        patch.durationMinutes,
        before.durationMinutes,
        {
          min: 1,
          max: MAX_DURATION_MIN,
          code: "INVALID_DURATION",
          message: "Durasi harus berupa menit bulat antara 1 dan 43.200.",
        },
      ),
      priceVerified: readFlag(
        patch.priceVerified,
        row.price_verified,
        "Status harga",
      ),
      active: readFlag(patch.active, row.active, "Status aktif"),
    };

    db.prepare(`
      UPDATE services
      SET estimated_price_idr = ?, default_duration_min = ?, price_verified = ?,
          active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      after.priceIdr,
      after.durationMinutes,
      after.priceVerified ? 1 : 0,
      after.active ? 1 : 0,
      nowIso(),
      row.id,
    );
    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "service.update",
      entityType: "service",
      entityId: row.id,
      metadata: { code: row.code, before, after },
    });
    return mapServiceRow(
      db.prepare("SELECT * FROM services WHERE id = ?").get(row.id),
    );
  });
}
