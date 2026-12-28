import { randomBytes, randomUUID } from "node:crypto";

import { recordAudit } from "./audit.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { getServiceWorkflow } from "./operations-profile.mjs";
import { hasPermission, requirePermission } from "./rbac.mjs";
import { nowIso, toWibDateString } from "./time.mjs";

const WO_STATUSES = new Set([
  "checked_in",
  "in_progress",
  "qc",
  "ready",
  "handed_over",
  "cancelled",
]);

const ALLOWED_WO_TRANSITIONS = Object.freeze({
  checked_in: new Set(["in_progress", "cancelled"]),
  in_progress: new Set(["qc", "cancelled"]),
  qc: new Set(["in_progress", "ready", "cancelled"]),
  ready: new Set(["qc", "cancelled"]),
  handed_over: new Set(),
  cancelled: new Set(),
});

function normalizeText(
  raw,
  label,
  { required = false, minLen = 0, maxLen = 500 } = {},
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

function normalizeOptionalIdempotencyKey(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") {
    throw new OsError(
      400,
      "INVALID_IDEMPOTENCY_KEY",
      "idempotencyKey wajib berupa teks.",
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 120) {
    throw new OsError(
      400,
      "INVALID_IDEMPOTENCY_KEY",
      "idempotencyKey maksimal 120 karakter.",
    );
  }
  return trimmed;
}

function normalizeOptionalIso(raw, label) {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new OsError(400, "INVALID_DATETIME", `${label} tidak valid.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    throw new OsError(400, "INVALID_DATETIME", `${label} tidak valid.`);
  }
  return new Date(parsed).toISOString();
}

function generateWoNumber(db) {
  const dateStamp = toWibDateString(nowIso()).replace(/-/gu, "");
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = randomBytes(2).toString("hex").toUpperCase();
    const candidate = `WO-PW-${dateStamp}-${suffix}`;
    const existing = db
      .prepare("SELECT id FROM work_orders WHERE wo_number = ?")
      .get(candidate);
    if (!existing) return candidate;
  }
  return `WO-PW-${dateStamp}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

function buildDefaultChecklist(serviceCategory) {
  const workflow = getServiceWorkflow(serviceCategory);
  if (!workflow) return [];
  return workflow.stages.map((stage) => ({
    item: stage,
    passed: false,
    note: "",
  }));
}

function validateInitialLineItems(
  rawItems,
  fallbackDescription,
  fallbackPrice,
) {
  if (rawItems === undefined || rawItems === null) {
    const unitPriceIdr =
      Number.isSafeInteger(fallbackPrice) && fallbackPrice >= 0
        ? fallbackPrice
        : 0;
    return [
      {
        description: fallbackDescription,
        quantity: 1,
        unitPriceIdr,
        lineTotalIdr: unitPriceIdr,
      },
    ];
  }
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new OsError(
      400,
      "INVALID_LINE_ITEMS",
      "Daftar item awal invoice minimal berisi 1 baris.",
    );
  }
  if (rawItems.length > 50) {
    throw new OsError(
      400,
      "INVALID_LINE_ITEMS",
      "Jumlah item awal invoice maksimal 50 baris.",
    );
  }

  let runningTotal = 0;
  const normalized = rawItems.map((entry, idx) => {
    if (!entry || typeof entry !== "object") {
      throw new OsError(
        400,
        "INVALID_LINE_ITEMS",
        `Item baris ke-${idx + 1} tidak valid.`,
      );
    }
    const description = normalizeText(
      entry.description,
      `Deskripsi item ke-${idx + 1}`,
      { required: true, minLen: 2, maxLen: 200 },
    );
    const quantity = entry.quantity;
    const unitPriceIdr = entry.unitPriceIdr;
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 1000) {
      throw new OsError(
        400,
        "INVALID_LINE_ITEMS",
        `Kuantitas item ke-${idx + 1} harus bilangan bulat positif.`,
      );
    }
    if (!Number.isSafeInteger(unitPriceIdr) || unitPriceIdr < 0) {
      throw new OsError(
        400,
        "INVALID_LINE_ITEMS",
        `Harga satuan item ke-${idx + 1} harus bilangan bulat IDR non-negatif.`,
      );
    }
    const lineTotalIdr = quantity * unitPriceIdr;
    if (
      !Number.isSafeInteger(lineTotalIdr) ||
      !Number.isSafeInteger(runningTotal + lineTotalIdr)
    ) {
      throw new OsError(
        400,
        "INVALID_AMOUNT",
        "Total nilai invoice melampaui batas integer yang aman.",
      );
    }
    runningTotal += lineTotalIdr;
    return { description, quantity, unitPriceIdr, lineTotalIdr };
  });

  return normalized;
}

function mapWorkOrderRow(row, includeCustomerPii) {
  const base = {
    id: row.id,
    wo_number: row.wo_number,
    booking_id: row.booking_id ?? null,
    vehicle_id: row.vehicle_id,
    service_id: row.service_id ?? null,
    service_summary: row.service_summary,
    status: row.status,
    estimated_end_at: row.estimated_end_at ?? null,
    job_approved: row.job_approved === 1,
    approved_by_name: row.approved_by_name ?? null,
    approval_note: row.approval_note || "",
    approved_at: row.approved_at ?? null,
    qc_passed: row.qc_passed === 1,
    qc_checklist_json: row.qc_checklist_json || "[]",
    qc_notes: row.qc_notes || "",
    qc_at: row.qc_at ?? null,
    handover_receiver_name: row.handover_receiver_name ?? null,
    handover_notes: row.handover_notes || "",
    handed_over_at: row.handed_over_at ?? null,
    checked_in_at: row.checked_in_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    plate_number: row.plate_number ?? null,
    make_model: row.make_model ?? null,
    vehicle_color: row.vehicle_color ?? null,
    pickup_requested: row.pickup_requested === 1,
    delivery_requested: row.delivery_requested === 1,
  };
  if (!includeCustomerPii) {
    return base;
  }
  return {
    ...base,
    customer_id: row.customer_id,
    idempotency_key: row.idempotency_key ?? null,
    approved_by_user_id: row.approved_by_user_id ?? null,
    qc_by_user_id: row.qc_by_user_id ?? null,
    handed_over_by_user_id: row.handed_over_by_user_id ?? null,
    checked_in_by_user_id: row.checked_in_by_user_id ?? null,
    customer_name: row.customer_name ?? null,
    customer_phone: row.customer_phone ?? null,
  };
}

function selectWorkOrderWithJoins(db, woId, includeCustomerPii = true) {
  if (!includeCustomerPii) {
    return db
      .prepare(`
        SELECT
          wo.id,
          wo.wo_number,
          wo.booking_id,
          wo.vehicle_id,
          wo.service_id,
          wo.service_summary,
          wo.status,
          wo.estimated_end_at,
          wo.job_approved,
          wo.approved_by_name,
          wo.approval_note,
          wo.approved_at,
          wo.qc_passed,
          wo.qc_checklist_json,
          wo.qc_notes,
          wo.qc_at,
          wo.handover_receiver_name,
          wo.handover_notes,
          wo.handed_over_at,
          wo.checked_in_at,
          wo.created_at,
          wo.updated_at,
          v.plate_number,
          v.make_model,
          v.color AS vehicle_color,
          b.pickup_requested,
          b.delivery_requested
        FROM work_orders wo
        JOIN vehicles v ON v.id = wo.vehicle_id
        LEFT JOIN bookings b ON b.id = wo.booking_id
        WHERE wo.id = ?
      `)
      .get(woId);
  }
  return db
    .prepare(`
      SELECT
        wo.*,
        c.full_name AS customer_name,
        c.phone_display AS customer_phone,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color,
        b.pickup_requested,
        b.delivery_requested
      FROM work_orders wo
      JOIN customers c ON c.id = wo.customer_id
      JOIN vehicles v ON v.id = wo.vehicle_id
      LEFT JOIN bookings b ON b.id = wo.booking_id
      WHERE wo.id = ?
    `)
    .get(woId);
}

function selectInvoiceForWorkOrder(db, workOrderId) {
  return (
    db
      .prepare(`
        SELECT *
        FROM invoices
        WHERE work_order_id = ?
          AND status IN ('draft', 'final')
        LIMIT 1
      `)
      .get(workOrderId) ||
    db
      .prepare(`
        SELECT *
        FROM invoices
        WHERE work_order_id = ?
        ORDER BY created_at DESC, rowid DESC
        LIMIT 1
      `)
      .get(workOrderId) ||
    null
  );
}

function normalizeArrivalCondition(raw) {
  if (raw === undefined || raw === null) {
    return { scratches: null, dents: null, belongings: null };
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      "Kondisi mobil saat datang tidak valid.",
    );
  }
  return {
    scratches: normalizeText(raw.scratches, "Baret saat datang") || null,
    dents: normalizeText(raw.dents, "Penyok saat datang") || null,
    belongings: normalizeText(raw.belongings, "Barang di dalam mobil") || null,
  };
}

function selectArrivalCondition(db, workOrderId) {
  const row = db
    .prepare(`
      SELECT
        wo.arrival_scratches, wo.arrival_dents, wo.arrival_belongings,
        wo.arrival_recorded_at, u.name AS recorded_by_name
      FROM work_orders wo
      LEFT JOIN users u ON u.id = wo.arrival_recorded_by_user_id
      WHERE wo.id = ?
    `)
    .get(workOrderId);
  if (!row.arrival_scratches && !row.arrival_dents && !row.arrival_belongings) {
    return null;
  }
  return {
    scratches: row.arrival_scratches ?? "",
    dents: row.arrival_dents ?? "",
    belongings: row.arrival_belongings ?? "",
    recordedByName: row.recorded_by_name ?? null,
    recordedAt: row.arrival_recorded_at,
  };
}

/**
 * Check-in found an existing job. Keeps the typed condition when that job has
 * none yet and work has not moved on. Returns false when typed text was not
 * stored, so the screen can tell the person who typed it.
 */
function keepArrivalForExistingJob(db, actor, existing, arrival) {
  if (!arrival.scratches && !arrival.dents && !arrival.belongings) return true;
  if (
    existing.arrival_scratches ||
    existing.arrival_dents ||
    existing.arrival_belongings
  ) {
    return (
      existing.arrival_scratches === arrival.scratches &&
      existing.arrival_dents === arrival.dents &&
      existing.arrival_belongings === arrival.belongings
    );
  }
  if (existing.status !== "checked_in") return false;
  const timestamp = nowIso();
  db.prepare(`
    UPDATE work_orders
    SET arrival_scratches = ?, arrival_dents = ?, arrival_belongings = ?,
        arrival_recorded_by_user_id = ?, arrival_recorded_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    arrival.scratches,
    arrival.dents,
    arrival.belongings,
    actor.id,
    timestamp,
    timestamp,
    existing.id,
  );
  recordAudit(db, {
    actorUserId: actor.id,
    actorRole: actor.role,
    action: "work_order.arrival_condition",
    entityType: "work_order",
    entityId: existing.id,
    metadata: { woNumber: existing.wo_number },
  });
  return true;
}

export function checkInWorkOrder(db, actor, input = {}) {
  requirePermission(actor, "work_orders:checkin");

  const bookingId =
    typeof input.bookingId === "string" && input.bookingId.trim()
      ? input.bookingId.trim()
      : null;
  const idempotencyKey = normalizeOptionalIdempotencyKey(input.idempotencyKey);
  const arrival = normalizeArrivalCondition(input.arrivalCondition);

  return withTransaction(db, () => {
    const existingByBooking = bookingId
      ? db
          .prepare("SELECT * FROM work_orders WHERE booking_id = ?")
          .get(bookingId)
      : null;
    const existingByKey = idempotencyKey
      ? db
          .prepare("SELECT * FROM work_orders WHERE idempotency_key = ?")
          .get(idempotencyKey)
      : null;

    if (
      existingByBooking &&
      existingByKey &&
      existingByBooking.id !== existingByKey.id
    ) {
      throw new OsError(
        409,
        "IDEMPOTENCY_CONFLICT",
        "idempotencyKey sudah dipakai pada Work Order yang berbeda.",
      );
    }

    if (existingByKey) {
      const reqCustomerId =
        typeof input.customerId === "string" && input.customerId.trim()
          ? input.customerId.trim()
          : null;
      const reqVehicleId =
        typeof input.vehicleId === "string" && input.vehicleId.trim()
          ? input.vehicleId.trim()
          : null;
      const bookingMismatch = bookingId
        ? existingByKey.booking_id !== bookingId
        : Boolean(existingByKey.booking_id);
      const customerMismatch =
        !bookingId &&
        reqCustomerId !== null &&
        existingByKey.customer_id !== reqCustomerId;
      const vehicleMismatch =
        !bookingId &&
        reqVehicleId !== null &&
        existingByKey.vehicle_id !== reqVehicleId;
      if (bookingMismatch || customerMismatch || vehicleMismatch) {
        throw new OsError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "idempotencyKey sudah dipakai pada booking atau kendaraan lain.",
        );
      }
    }

    const existing = existingByBooking || existingByKey;
    if (existing) {
      const arrivalConditionSaved = keepArrivalForExistingJob(
        db,
        actor,
        existing,
        arrival,
      );
      const joined = selectWorkOrderWithJoins(db, existing.id, true);
      const draftInvoice = selectInvoiceForWorkOrder(db, existing.id);
      return {
        workOrder: mapWorkOrderRow(joined, true),
        draftInvoice,
        created: false,
        arrivalConditionSaved,
      };
    }

    let customerId = null;
    let vehicleId = null;
    let serviceRow = null;
    let serviceSummary = "";
    let estimatedEndAt = normalizeOptionalIso(
      input.estimatedEndAt,
      "Perkiraan selesai",
    );

    if (bookingId) {
      const booking = db
        .prepare("SELECT * FROM bookings WHERE id = ?")
        .get(bookingId);
      if (!booking) {
        throw new OsError(404, "BOOKING_NOT_FOUND", "Booking tidak ditemukan.");
      }
      if (booking.status !== "confirmed") {
        throw new OsError(
          409,
          "INVALID_BOOKING_STATUS",
          "Check-in Work Order hanya diizinkan dari booking berstatus confirmed.",
        );
      }
      if (!booking.customer_id || !booking.vehicle_id) {
        throw new OsError(
          400,
          "BOOKING_INCOMPLETE",
          "Tautkan pelanggan dan kendaraan ke booking sebelum check-in Work Order.",
        );
      }
      customerId = booking.customer_id;
      vehicleId = booking.vehicle_id;
      if (booking.service_id) {
        serviceRow =
          db
            .prepare("SELECT * FROM services WHERE id = ?")
            .get(booking.service_id) || null;
      }
      serviceSummary =
        normalizeText(input.serviceSummary, "Ringkasan layanan", {
          maxLen: 200,
        }) || booking.service_name;
      if (!estimatedEndAt && booking.estimated_end_at) {
        estimatedEndAt = booking.estimated_end_at;
      }
    } else {
      customerId = normalizeText(input.customerId, "Pelanggan", {
        required: true,
        maxLen: 100,
      });
      vehicleId = normalizeText(input.vehicleId, "Kendaraan", {
        required: true,
        maxLen: 100,
      });
      const customer = db
        .prepare("SELECT id FROM customers WHERE id = ?")
        .get(customerId);
      if (!customer) {
        throw new OsError(
          404,
          "CUSTOMER_NOT_FOUND",
          "Pelanggan tidak ditemukan.",
        );
      }
      const vehicle = db
        .prepare("SELECT id, customer_id FROM vehicles WHERE id = ?")
        .get(vehicleId);
      if (!vehicle) {
        throw new OsError(
          404,
          "VEHICLE_NOT_FOUND",
          "Kendaraan tidak ditemukan.",
        );
      }
      if (vehicle.customer_id !== customer.id) {
        throw new OsError(
          400,
          "VEHICLE_CUSTOMER_MISMATCH",
          "Kendaraan tidak terdaftar atas pelanggan yang dipilih.",
        );
      }
      if (typeof input.serviceId === "string" && input.serviceId.trim()) {
        serviceRow = db
          .prepare("SELECT * FROM services WHERE id = ? AND active = 1")
          .get(input.serviceId.trim());
        if (!serviceRow) {
          throw new OsError(
            404,
            "SERVICE_NOT_FOUND",
            "Layanan tidak ditemukan.",
          );
        }
      }
      serviceSummary = normalizeText(
        input.serviceSummary || serviceRow?.name,
        "Ringkasan layanan",
        { required: true, minLen: 2, maxLen: 200 },
      );
    }

    const defaultChecklist = buildDefaultChecklist(serviceRow?.category || "");
    const lines = validateInitialLineItems(
      input.initialLineItems,
      serviceSummary,
      serviceRow ? Number(serviceRow.estimated_price_idr) : 0,
    );
    const subtotalIdr = lines.reduce((sum, item) => sum + item.lineTotalIdr, 0);

    const woId = randomUUID();
    const woNumber = generateWoNumber(db);
    const invoiceId = randomUUID();
    const timestamp = nowIso();
    const hasArrival = Boolean(
      arrival.scratches || arrival.dents || arrival.belongings,
    );

    db.prepare(`
      INSERT INTO work_orders (
        id, wo_number, booking_id, customer_id, vehicle_id, service_id,
        service_summary, status, idempotency_key, estimated_end_at,
        job_approved, approved_by_name, approval_note, approved_at, approved_by_user_id,
        qc_passed, qc_checklist_json, qc_notes, qc_by_user_id, qc_at,
        handover_receiver_name, handover_notes, handed_over_by_user_id, handed_over_at,
        checked_in_by_user_id, checked_in_at, created_at, updated_at,
        arrival_scratches, arrival_dents, arrival_belongings,
        arrival_recorded_by_user_id, arrival_recorded_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 'checked_in', ?, ?, 0, NULL, '', NULL, NULL, 0, ?, '', NULL, NULL, NULL, '', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      woId,
      woNumber,
      bookingId,
      customerId,
      vehicleId,
      serviceRow ? serviceRow.id : null,
      serviceSummary,
      idempotencyKey,
      estimatedEndAt,
      JSON.stringify(defaultChecklist),
      actor.id,
      timestamp,
      timestamp,
      timestamp,
      arrival.scratches,
      arrival.dents,
      arrival.belongings,
      hasArrival ? actor.id : null,
      hasArrival ? timestamp : null,
    );

    if (bookingId) {
      db.prepare(`
        UPDATE bookings
        SET status = 'checked_in', version = version + 1, updated_at = ?
        WHERE id = ?
      `).run(timestamp, bookingId);
    }

    db.prepare(`
      INSERT INTO invoices (
        id, work_order_id, correction_of_invoice_id, invoice_number,
        status, external_pos_reference,
        subtotal_idr, discount_idr, tax_idr, total_idr, paid_idr, balance_idr,
        final_snapshot_json, issued_by_user_id, issued_at,
        void_reason, voided_by_user_id, voided_at,
        created_at, updated_at
      )
      VALUES (?, ?, NULL, NULL, 'draft', '', ?, 0, 0, ?, 0, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?)
    `).run(
      invoiceId,
      woId,
      subtotalIdr,
      subtotalIdr,
      subtotalIdr,
      timestamp,
      timestamp,
    );

    const insertLine = db.prepare(`
      INSERT INTO invoice_lines (
        id, invoice_id, position, description, quantity, unit_price_idr, line_total_idr, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      insertLine.run(
        randomUUID(),
        invoiceId,
        idx,
        line.description,
        line.quantity,
        line.unitPriceIdr,
        line.lineTotalIdr,
        timestamp,
      );
    }

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "work_order.checkin",
      entityType: "work_order",
      entityId: woId,
      metadata: {
        woNumber,
        bookingId,
        serviceCategory: serviceRow?.category ?? null,
        qcStageCount: defaultChecklist.length,
        draftInvoiceId: invoiceId,
      },
    });

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "invoice.draft_create",
      entityType: "invoice",
      entityId: invoiceId,
      metadata: {
        workOrderId: woId,
        subtotalIdr,
        lineCount: lines.length,
      },
    });

    const createdWo = selectWorkOrderWithJoins(db, woId, true);
    const createdInvoice = db
      .prepare("SELECT * FROM invoices WHERE id = ?")
      .get(invoiceId);

    return {
      workOrder: mapWorkOrderRow(createdWo, true),
      draftInvoice: createdInvoice,
      created: true,
    };
  });
}

export function listWorkOrders(db, actor, filter = {}) {
  requirePermission(actor, "work_orders:read");
  const includeCustomerPii = hasPermission(actor.role, "customers:read");

  const conditions = [];
  const params = [];

  if (typeof filter.status === "string" && filter.status.trim()) {
    const status = filter.status.trim();
    if (!WO_STATUSES.has(status)) {
      throw new OsError(
        400,
        "INVALID_STATUS",
        "Filter status Work Order tidak valid.",
      );
    }
    conditions.push("wo.status = ?");
    params.push(status);
  }

  if (filter.overdueOnly === true) {
    conditions.push(
      "wo.status NOT IN ('handed_over', 'cancelled') AND wo.estimated_end_at IS NOT NULL AND wo.estimated_end_at < ?",
    );
    params.push(nowIso());
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const sql = includeCustomerPii
    ? `
      SELECT
        wo.*,
        c.full_name AS customer_name,
        c.phone_display AS customer_phone,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color,
        b.pickup_requested,
        b.delivery_requested
      FROM work_orders wo
      JOIN customers c ON c.id = wo.customer_id
      JOIN vehicles v ON v.id = wo.vehicle_id
      LEFT JOIN bookings b ON b.id = wo.booking_id
      ${whereClause}
      ORDER BY wo.checked_in_at DESC, wo.created_at DESC
      LIMIT 300
    `
    : `
      SELECT
        wo.id,
        wo.wo_number,
        wo.booking_id,
        wo.vehicle_id,
        wo.service_id,
        wo.service_summary,
        wo.status,
        wo.estimated_end_at,
        wo.job_approved,
        wo.approved_by_name,
        wo.approval_note,
        wo.approved_at,
        wo.qc_passed,
        wo.qc_checklist_json,
        wo.qc_notes,
        wo.qc_at,
        wo.handover_receiver_name,
        wo.handover_notes,
        wo.handed_over_at,
        wo.checked_in_at,
        wo.created_at,
        wo.updated_at,
        v.plate_number,
        v.make_model,
        v.color AS vehicle_color,
        b.pickup_requested,
        b.delivery_requested
      FROM work_orders wo
      JOIN vehicles v ON v.id = wo.vehicle_id
      LEFT JOIN bookings b ON b.id = wo.booking_id
      ${whereClause}
      ORDER BY wo.checked_in_at DESC, wo.created_at DESC
      LIMIT 300
    `;

  return db
    .prepare(sql)
    .all(...params)
    .map((row) => mapWorkOrderRow(row, includeCustomerPii));
}

export function getWorkOrderById(db, actor, woId) {
  requirePermission(actor, "work_orders:read");
  if (typeof woId !== "string" || !woId.trim()) {
    throw new OsError(
      400,
      "INVALID_WORK_ORDER_ID",
      "ID Work Order tidak valid.",
    );
  }

  const includeCustomerPii = hasPermission(actor.role, "customers:read");
  const includeFinancials = hasPermission(actor.role, "invoices:read");
  const row = selectWorkOrderWithJoins(db, woId.trim(), includeCustomerPii);
  if (!row) {
    throw new OsError(
      404,
      "WORK_ORDER_NOT_FOUND",
      "Work Order tidak ditemukan.",
    );
  }

  const vehicle = db
    .prepare(
      "SELECT id, plate_number, make_model, color, year FROM vehicles WHERE id = ?",
    )
    .get(row.vehicle_id);

  const customer = includeCustomerPii
    ? db
        .prepare(
          "SELECT id, full_name, phone_display, email FROM customers WHERE id = ?",
        )
        .get(row.customer_id) || null
    : null;

  // The note can hold a home address, so it follows the customer permission.
  const pickupNotes = includeCustomerPii
    ? (db
        .prepare("SELECT pickup_notes FROM bookings WHERE id = ?")
        .get(row.booking_id ?? "")?.pickup_notes ?? "")
    : null;

  const invoiceRow = includeFinancials
    ? selectInvoiceForWorkOrder(db, row.id)
    : null;
  const invoiceSummary = invoiceRow
    ? {
        id: invoiceRow.id,
        invoice_number: invoiceRow.invoice_number,
        status: invoiceRow.status,
        external_pos_reference: invoiceRow.external_pos_reference || "",
        total_idr: invoiceRow.total_idr,
        paid_idr: invoiceRow.paid_idr,
        balance_idr: invoiceRow.balance_idr,
      }
    : null;

  return {
    workOrder: mapWorkOrderRow(row, includeCustomerPii),
    vehicle,
    customer,
    pickupNotes,
    arrivalCondition: selectArrivalCondition(db, row.id),
    invoiceSummary,
  };
}

export function approveWorkOrderJob(db, actor, woId, input = {}) {
  requirePermission(actor, "work_orders:checkin");
  if (typeof woId !== "string" || !woId.trim()) {
    throw new OsError(
      400,
      "INVALID_WORK_ORDER_ID",
      "ID Work Order tidak valid.",
    );
  }
  const approvedByName = normalizeText(
    input.approvedByName,
    "Nama pemberi persetujuan pekerjaan",
    { required: true, minLen: 2, maxLen: 120 },
  );
  const note = normalizeText(input.note, "Catatan persetujuan", {
    maxLen: 500,
  });

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM work_orders WHERE id = ?")
      .get(woId.trim());
    if (!existing) {
      throw new OsError(
        404,
        "WORK_ORDER_NOT_FOUND",
        "Work Order tidak ditemukan.",
      );
    }
    if (existing.status === "handed_over" || existing.status === "cancelled") {
      throw new OsError(
        409,
        "INVALID_STATUS_TRANSITION",
        "Persetujuan pekerjaan tidak dapat diubah pada Work Order yang sudah selesai atau dibatalkan.",
      );
    }

    const timestamp = nowIso();
    db.prepare(`
      UPDATE work_orders
      SET job_approved = 1,
          approved_by_name = ?,
          approval_note = ?,
          approved_at = ?,
          approved_by_user_id = ?,
          updated_at = ?
      WHERE id = ?
    `).run(approvedByName, note, timestamp, actor.id, timestamp, existing.id);

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "work_order.job_approved",
      entityType: "work_order",
      entityId: existing.id,
      metadata: { woNumber: existing.wo_number, hasNote: Boolean(note) },
    });

    return mapWorkOrderRow(
      selectWorkOrderWithJoins(
        db,
        existing.id,
        hasPermission(actor.role, "customers:read"),
      ),
      hasPermission(actor.role, "customers:read"),
    );
  });
}

export function updateWorkOrderStatus(db, actor, woId, input = {}) {
  requirePermission(actor, "work_orders:progress");
  if (typeof woId !== "string" || !woId.trim()) {
    throw new OsError(
      400,
      "INVALID_WORK_ORDER_ID",
      "ID Work Order tidak valid.",
    );
  }
  const nextStatus =
    typeof input.status === "string" ? input.status.trim() : "";
  if (
    nextStatus !== "in_progress" &&
    nextStatus !== "qc" &&
    nextStatus !== "ready" &&
    nextStatus !== "cancelled"
  ) {
    throw new OsError(
      400,
      "INVALID_STATUS",
      "Status tujuan harus in_progress, qc, ready, atau cancelled.",
    );
  }
  if (nextStatus === "cancelled") {
    requirePermission(actor, "work_orders:checkin");
  }
  const note = normalizeText(input.note, "Catatan status", { maxLen: 500 });

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM work_orders WHERE id = ?")
      .get(woId.trim());
    if (!existing) {
      throw new OsError(
        404,
        "WORK_ORDER_NOT_FOUND",
        "Work Order tidak ditemukan.",
      );
    }

    const allowed = ALLOWED_WO_TRANSITIONS[existing.status];
    if (!allowed || !allowed.has(nextStatus)) {
      throw new OsError(
        409,
        "INVALID_STATUS_TRANSITION",
        `Status Work Order '${existing.status}' tidak dapat diubah menjadi '${nextStatus}'.`,
      );
    }
    if (nextStatus === "in_progress" && existing.job_approved !== 1) {
      throw new OsError(
        400,
        "APPROVAL_REQUIRED",
        "Persetujuan pekerjaan harus dicatat sebelum memulai pengerjaan.",
      );
    }
    if (nextStatus === "ready" && existing.qc_passed !== 1) {
      throw new OsError(
        400,
        "QC_REQUIRED",
        "Pemeriksaan QC harus lulus (passed) sebelum Work Order dinyatakan siap serah terima.",
      );
    }

    if (nextStatus === "cancelled") {
      const activeFinalInvoice = db
        .prepare(
          "SELECT id FROM invoices WHERE work_order_id = ? AND status = 'final' LIMIT 1",
        )
        .get(existing.id);
      if (activeFinalInvoice) {
        throw new OsError(
          409,
          "WORK_ORDER_HAS_FINAL_INVOICE",
          "Work Order memiliki invoice final aktif. Void invoice terlebih dahulu sebelum membatalkan Work Order.",
        );
      }
    }

    const shouldResetQc =
      (existing.status === "qc" && nextStatus === "in_progress") ||
      (existing.status === "ready" && nextStatus === "qc");

    const timestamp = nowIso();
    if (shouldResetQc) {
      db.prepare(`
        UPDATE work_orders
        SET status = ?, qc_passed = 0, qc_at = NULL, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, timestamp, existing.id);
    } else {
      db.prepare(`
        UPDATE work_orders
        SET status = ?, updated_at = ?
        WHERE id = ?
      `).run(nextStatus, timestamp, existing.id);
    }

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "work_order.status_update",
      entityType: "work_order",
      entityId: existing.id,
      metadata: {
        woNumber: existing.wo_number,
        fromStatus: existing.status,
        toStatus: nextStatus,
        ...(shouldResetQc ? { qcReset: true } : {}),
        hasNote: Boolean(note),
      },
    });

    const includeCustomerPii = hasPermission(actor.role, "customers:read");
    return mapWorkOrderRow(
      selectWorkOrderWithJoins(db, existing.id, includeCustomerPii),
      includeCustomerPii,
    );
  });
}

export function recordWorkOrderQc(db, actor, woId, input = {}) {
  requirePermission(actor, "work_orders:progress");
  if (typeof woId !== "string" || !woId.trim()) {
    throw new OsError(
      400,
      "INVALID_WORK_ORDER_ID",
      "ID Work Order tidak valid.",
    );
  }
  if (typeof input.passed !== "boolean") {
    throw new OsError(
      400,
      "INVALID_INPUT",
      "Status lulus QC (passed) wajib berupa boolean.",
    );
  }
  if (!Array.isArray(input.checklist)) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      "Checklist QC wajib berupa daftar item.",
    );
  }
  if (input.checklist.length > 40) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      "Jumlah item checklist QC maksimal 40.",
    );
  }

  const normalizedChecklist = input.checklist.map((entry, idx) => {
    if (!entry || typeof entry !== "object") {
      throw new OsError(
        400,
        "INVALID_INPUT",
        `Item checklist QC ke-${idx + 1} tidak valid.`,
      );
    }
    const item = normalizeText(entry.item, `Nama item QC ke-${idx + 1}`, {
      required: true,
      minLen: 2,
      maxLen: 200,
    });
    if (typeof entry.passed !== "boolean") {
      throw new OsError(
        400,
        "INVALID_INPUT",
        `Status lulus item QC ke-${idx + 1} wajib berupa boolean.`,
      );
    }
    const note = normalizeText(entry.note, `Catatan item QC ke-${idx + 1}`, {
      maxLen: 300,
    });
    return { item, passed: entry.passed, note };
  });

  if (
    input.passed &&
    normalizedChecklist.length > 0 &&
    normalizedChecklist.some((entry) => !entry.passed)
  ) {
    throw new OsError(
      400,
      "QC_CHECKLIST_INCOMPLETE",
      "Tidak dapat menandai QC lulus selama masih ada item checklist yang belum lulus.",
    );
  }

  const notes = normalizeText(input.notes, "Catatan QC", { maxLen: 1000 });

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM work_orders WHERE id = ?")
      .get(woId.trim());
    if (!existing) {
      throw new OsError(
        404,
        "WORK_ORDER_NOT_FOUND",
        "Work Order tidak ditemukan.",
      );
    }
    if (existing.status !== "in_progress" && existing.status !== "qc") {
      throw new OsError(
        409,
        "INVALID_STATUS_TRANSITION",
        "QC hanya dapat dicatat ketika Work Order berstatus in_progress atau qc.",
      );
    }

    const timestamp = nowIso();
    const nextStatus =
      existing.status === "in_progress" ? "qc" : existing.status;

    db.prepare(`
      UPDATE work_orders
      SET status = ?,
          qc_passed = ?,
          qc_checklist_json = ?,
          qc_notes = ?,
          qc_by_user_id = ?,
          qc_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      input.passed ? 1 : 0,
      JSON.stringify(normalizedChecklist),
      notes,
      actor.id,
      timestamp,
      timestamp,
      existing.id,
    );

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "work_order.qc_recorded",
      entityType: "work_order",
      entityId: existing.id,
      metadata: {
        woNumber: existing.wo_number,
        passed: input.passed,
        itemCount: normalizedChecklist.length,
      },
    });

    const includeCustomerPii = hasPermission(actor.role, "customers:read");
    return mapWorkOrderRow(
      selectWorkOrderWithJoins(db, existing.id, includeCustomerPii),
      includeCustomerPii,
    );
  });
}

export function handoverWorkOrder(db, actor, woId, input = {}) {
  requirePermission(actor, "work_orders:handover");
  if (typeof woId !== "string" || !woId.trim()) {
    throw new OsError(
      400,
      "INVALID_WORK_ORDER_ID",
      "ID Work Order tidak valid.",
    );
  }
  const receiverName = normalizeText(
    input.receiverName,
    "Nama penerima kendaraan",
    { required: true, minLen: 2, maxLen: 120 },
  );
  const notes = normalizeText(input.notes, "Catatan serah terima", {
    maxLen: 1000,
  });

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM work_orders WHERE id = ?")
      .get(woId.trim());
    if (!existing) {
      throw new OsError(
        404,
        "WORK_ORDER_NOT_FOUND",
        "Work Order tidak ditemukan.",
      );
    }
    if (existing.status !== "ready") {
      throw new OsError(
        409,
        "INVALID_STATUS_TRANSITION",
        "Serah terima kendaraan hanya diizinkan saat Work Order berstatus ready.",
      );
    }

    const timestamp = nowIso();
    db.prepare(`
      UPDATE work_orders
      SET status = 'handed_over',
          handover_receiver_name = ?,
          handover_notes = ?,
          handed_over_by_user_id = ?,
          handed_over_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(receiverName, notes, actor.id, timestamp, timestamp, existing.id);

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "work_order.handover",
      entityType: "work_order",
      entityId: existing.id,
      metadata: {
        woNumber: existing.wo_number,
        hasNotes: Boolean(notes),
      },
    });

    const includeCustomerPii = hasPermission(actor.role, "customers:read");
    return mapWorkOrderRow(
      selectWorkOrderWithJoins(db, existing.id, includeCustomerPii),
      includeCustomerPii,
    );
  });
}
