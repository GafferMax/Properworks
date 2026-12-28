import { randomUUID } from "node:crypto";

import { recordAudit } from "./audit.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { requirePermission } from "./rbac.mjs";
import { nowIso, parseWibLocalToIso, toWibDateString } from "./time.mjs";

// Workshop rules awaiting the client's confirmation; change them only here.
export const FOLLOWUP_WAIT_DAYS = 14;
export const RECONTACT_WAIT_DAYS = 30;
export const FOLLOWUP_REQUIRES_PROMO_CONSENT = true;

const DAY_MS = 86_400_000;
const MAX_SNOOZE_DAYS = 365;
const MAX_NOTES_LENGTH = 1000;
const CHANNELS = new Set(["whatsapp", "phone", "in_person"]);
const OUTCOMES = new Set(["sent", "replied", "no_answer", "postponed"]);

function daysBefore(iso, days) {
  return new Date(Date.parse(iso) - days * DAY_MS).toISOString();
}

function buildFollowupMessage(fullName, serviceSummary) {
  const service = serviceSummary || "perawatan kendaraan";
  return `Halo Kak ${fullName}, salam dari Properworks Autodetailing. Bagaimana kondisi hasil ${service} kendaraan Kakak sejauh ini? Bila perlu pengecekan atau jadwal perawatan berikutnya (wajib booking), silakan balas pesan ini. Terima kasih.`;
}

function mapCandidate(row) {
  const message = buildFollowupMessage(row.full_name, row.last_service_summary);
  return {
    customerId: row.id,
    fullName: row.full_name,
    phoneDisplay: row.phone_display,
    lastServiceAt: row.last_service_at,
    lastServiceSummary: row.last_service_summary || "Perawatan workshop",
    completedWoCount: Number(row.completed_wo_count),
    lastContactAt: row.last_contact_at ?? null,
    promoConsent: row.promo_consent === 1,
    whatsappUrl: `https://wa.me/${row.phone_normalized}?text=${encodeURIComponent(message)}`,
    message,
  };
}

function isWaiting(row, now) {
  if (!row.last_contact_at) return false;
  if (row.snooze_until) return row.snooze_until > toWibDateString(now);
  return row.last_contact_at > daysBefore(now, RECONTACT_WAIT_DAYS);
}

/**
 * Customers whose car went home at least FOLLOWUP_WAIT_DAYS ago, who have no
 * car in the workshop, no open booking and no recent contact. Oldest first.
 */
export function listFollowupCandidates(
  db,
  actor,
  { now = nowIso(), limit = 50 } = {},
) {
  requirePermission(actor, "customers:read");

  const rows = db
    .prepare(`
      WITH served AS (
        SELECT
          customer_id,
          MAX(handed_over_at) AS last_service_at,
          COUNT(*) AS completed_wo_count
        FROM work_orders
        WHERE status = 'handed_over'
        GROUP BY customer_id
      )
      SELECT
        c.id, c.full_name, c.phone_display, c.phone_normalized,
        c.promo_consent, c.promo_opt_out,
        served.last_service_at,
        served.completed_wo_count,
        (
          SELECT w.service_summary FROM work_orders w
          WHERE w.customer_id = c.id AND w.status = 'handed_over'
          ORDER BY w.handed_over_at DESC
          LIMIT 1
        ) AS last_service_summary,
        contact.created_at AS last_contact_at,
        contact.snooze_until
      FROM served
      JOIN customers c ON c.id = served.customer_id
      LEFT JOIN customer_contact_logs contact ON contact.id = (
        SELECT l.id FROM customer_contact_logs l
        WHERE l.customer_id = c.id
        ORDER BY l.created_at DESC, l.rowid DESC
        LIMIT 1
      )
      WHERE served.last_service_at <= ?
        AND NOT EXISTS (
          SELECT 1 FROM work_orders w
          WHERE w.customer_id = c.id
            AND w.status NOT IN ('handed_over', 'cancelled')
        )
        AND NOT EXISTS (
          SELECT 1 FROM bookings b
          WHERE (
              b.customer_id = c.id
              OR b.guest_phone_normalized = c.phone_normalized
            )
            AND (
              b.status = 'pending'
              OR (
                b.status IN ('confirmed', 'rescheduled')
                AND COALESCE(b.confirmed_start_at, b.preferred_start_at) >= ?
              )
            )
        )
      ORDER BY served.last_service_at ASC, c.id ASC
    `)
    .all(
      daysBefore(now, FOLLOWUP_WAIT_DAYS),
      // An appointment counts for its whole day, also before the car is checked in.
      parseWibLocalToIso(toWibDateString(now), "00:00"),
    )
    .filter((row) => !isWaiting(row, now));

  const reachable = rows.filter((row) => row.promo_opt_out === 0);
  const eligible = FOLLOWUP_REQUIRES_PROMO_CONSENT
    ? reachable.filter((row) => row.promo_consent === 1)
    : reachable;

  return {
    candidates: eligible.slice(0, limit).map(mapCandidate),
    eligibleCount: eligible.length,
    excludedOptOutCount: rows.length - reachable.length,
    excludedNoConsentCount: reachable.length - eligible.length,
  };
}

function requireCustomer(db, customerId) {
  const row = db
    .prepare("SELECT id FROM customers WHERE id = ?")
    .get(customerId);
  if (!row) {
    throw new OsError(404, "CUSTOMER_NOT_FOUND", "Pelanggan tidak ditemukan.");
  }
}

function readSnoozeUntil(raw, outcome) {
  if (outcome !== "postponed") {
    if (raw === undefined || raw === null || raw === "") return null;
    throw new OsError(
      400,
      "INVALID_SNOOZE",
      "Tanggal tunda hanya untuk hasil kontak yang ditunda.",
    );
  }
  // Rejects dates that do not exist, such as 31 February.
  const date = toWibDateString(parseWibLocalToIso(raw, "12:00"));
  const now = nowIso();
  if (
    date <= toWibDateString(now) ||
    date > toWibDateString(daysBefore(now, -MAX_SNOOZE_DAYS))
  ) {
    throw new OsError(
      400,
      "INVALID_SNOOZE",
      "Tanggal tunda harus mulai besok dan paling lama satu tahun.",
    );
  }
  return date;
}

export function recordCustomerContact(db, actor, customerId, input = {}) {
  requirePermission(actor, "customers:write");
  const { channel, outcome } = input;
  if (!CHANNELS.has(channel)) {
    throw new OsError(
      400,
      "INVALID_CHANNEL",
      "Saluran kontak harus whatsapp, phone, atau in_person.",
    );
  }
  if (!OUTCOMES.has(outcome)) {
    throw new OsError(400, "INVALID_OUTCOME", "Hasil kontak tidak dikenal.");
  }
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  if (
    (input.notes !== undefined && typeof input.notes !== "string") ||
    notes.length > MAX_NOTES_LENGTH
  ) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      `Catatan kontak berupa teks, maksimal ${MAX_NOTES_LENGTH} karakter.`,
    );
  }
  const snoozeUntil = readSnoozeUntil(input.snoozeUntil, outcome);

  return withTransaction(db, () => {
    requireCustomer(db, customerId);
    const contact = {
      id: randomUUID(),
      customer_id: customerId,
      channel,
      outcome,
      notes,
      snooze_until: snoozeUntil,
      actor_name: actor.name,
      created_at: nowIso(),
    };
    db.prepare(`
      INSERT INTO customer_contact_logs (
        id, customer_id, channel, outcome, notes, snooze_until,
        actor_user_id, actor_role, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      contact.id,
      customerId,
      channel,
      outcome,
      notes,
      snoozeUntil,
      actor.id,
      actor.role,
      contact.created_at,
    );
    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "customer.contact_logged",
      entityType: "customer",
      entityId: customerId,
      metadata: { channel, outcome, snoozeUntil },
    });
    return contact;
  });
}

export function listCustomerContacts(db, actor, customerId) {
  requirePermission(actor, "customers:read");
  requireCustomer(db, customerId);
  return db
    .prepare(`
      SELECT
        l.id, l.customer_id, l.channel, l.outcome, l.notes, l.snooze_until,
        u.name AS actor_name, l.created_at
      FROM customer_contact_logs l
      LEFT JOIN users u ON u.id = l.actor_user_id
      WHERE l.customer_id = ?
      ORDER BY l.created_at DESC, l.rowid DESC
      LIMIT 50
    `)
    .all(customerId);
}
