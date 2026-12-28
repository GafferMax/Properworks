import { randomUUID } from "node:crypto";

import { recordAudit } from "./audit.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { requirePermission } from "./rbac.mjs";
import { nowIso, parseWibLocalToIso, toWibDateString } from "./time.mjs";

const INVOICE_STATUSES = new Set(["draft", "final", "void"]);
const PAYMENT_METHODS = new Set(["cash", "transfer", "qris", "card", "other"]);

function normalizeOptionalIso(raw, label) {
  if (raw === undefined || raw === null || raw === "") {
    return nowIso();
  }
  if (typeof raw !== "string") {
    throw new OsError(400, "INVALID_DATETIME", `${label} tidak valid.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) return nowIso();
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    throw new OsError(400, "INVALID_DATETIME", `${label} tidak valid.`);
  }
  return new Date(parsed).toISOString();
}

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

function validateNonNegativeInt(raw, label, defaultValue = 0) {
  if (raw === undefined || raw === null) {
    return defaultValue;
  }
  if (!Number.isSafeInteger(raw) || raw < 0) {
    throw new OsError(
      400,
      "INVALID_AMOUNT",
      `${label} wajib berupa bilangan bulat IDR non-negatif.`,
    );
  }
  return raw;
}

function validateDraftLines(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    throw new OsError(
      400,
      "INVALID_LINE_ITEMS",
      "Invoice minimal memiliki 1 baris item.",
    );
  }
  if (rawLines.length > 50) {
    throw new OsError(
      400,
      "INVALID_LINE_ITEMS",
      "Jumlah baris item maksimal 50.",
    );
  }

  let subtotalIdr = 0;
  const normalized = rawLines.map((entry, idx) => {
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
        "INVALID_AMOUNT",
        `Harga satuan item ke-${idx + 1} wajib berupa bilangan bulat IDR non-negatif.`,
      );
    }
    const lineTotalIdr = quantity * unitPriceIdr;
    if (
      !Number.isSafeInteger(lineTotalIdr) ||
      !Number.isSafeInteger(subtotalIdr + lineTotalIdr)
    ) {
      throw new OsError(
        400,
        "INVALID_AMOUNT",
        "Total nominal invoice melampaui batas integer yang aman.",
      );
    }
    subtotalIdr += lineTotalIdr;
    return { description, quantity, unitPriceIdr, lineTotalIdr };
  });

  return { lines: normalized, subtotalIdr };
}

function buildInvoiceDetailFromDb(db, invoiceId) {
  const invoice = db
    .prepare("SELECT * FROM invoices WHERE id = ?")
    .get(invoiceId);
  if (!invoice) {
    throw new OsError(404, "INVOICE_NOT_FOUND", "Invoice tidak ditemukan.");
  }

  const liveLines = db
    .prepare(
      "SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY position ASC",
    )
    .all(invoice.id);
  const payments = db
    .prepare(`
      SELECT p.*, u.name AS recorded_by_name, u.email AS recorded_by_email
      FROM payments p
      LEFT JOIN users u ON u.id = p.recorded_by_user_id
      WHERE p.invoice_id = ?
      ORDER BY p.paid_at ASC, p.rowid ASC
    `)
    .all(invoice.id);
  const workOrderRow = db
    .prepare("SELECT * FROM work_orders WHERE id = ?")
    .get(invoice.work_order_id);
  const customerRow = workOrderRow
    ? db
        .prepare(
          "SELECT id, full_name, phone_display, email FROM customers WHERE id = ?",
        )
        .get(workOrderRow.customer_id)
    : null;
  const vehicleRow = workOrderRow
    ? db
        .prepare(
          "SELECT id, plate_number, make_model, color, year FROM vehicles WHERE id = ?",
        )
        .get(workOrderRow.vehicle_id)
    : null;

  let snapshot = null;
  if (invoice.status !== "draft" && invoice.final_snapshot_json) {
    try {
      snapshot = JSON.parse(invoice.final_snapshot_json);
    } catch {
      snapshot = null;
    }
  }

  const lines = snapshot?.lines ? snapshot.lines : liveLines;
  const customer = snapshot?.customer ? snapshot.customer : customerRow;
  const vehicle = snapshot?.vehicle ? snapshot.vehicle : vehicleRow;
  const workOrder = snapshot?.workOrder
    ? {
        ...workOrderRow,
        ...snapshot.workOrder,
        qc_passed: workOrderRow?.qc_passed === 1,
        job_approved: workOrderRow?.job_approved === 1,
      }
    : workOrderRow
      ? {
          id: workOrderRow.id,
          wo_number: workOrderRow.wo_number,
          service_summary: workOrderRow.service_summary,
          status: workOrderRow.status,
          qc_passed: workOrderRow.qc_passed === 1,
          qc_at: workOrderRow.qc_at ?? null,
          job_approved: workOrderRow.job_approved === 1,
        }
      : null;

  return {
    invoice: snapshot
      ? {
          ...invoice,
          external_pos_reference:
            snapshot.external_pos_reference ??
            invoice.external_pos_reference ??
            "",
        }
      : invoice,
    lines,
    payments,
    workOrder,
    customer,
    vehicle,
  };
}

export function listInvoices(db, actor, filter = {}) {
  requirePermission(actor, "invoices:read");

  const conditions = [];
  const params = [];

  if (typeof filter.status === "string" && filter.status.trim()) {
    const status = filter.status.trim();
    if (!INVOICE_STATUSES.has(status)) {
      throw new OsError(
        400,
        "INVALID_STATUS",
        "Filter status invoice tidak valid.",
      );
    }
    conditions.push("i.status = ?");
    params.push(status);
  }

  if (filter.unpaidOnly === true) {
    conditions.push("i.status = 'final' AND i.balance_idr > 0");
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  return db
    .prepare(`
      SELECT
        i.*,
        wo.wo_number,
        wo.status AS wo_status,
        wo.qc_passed AS wo_qc_passed,
        c.full_name AS customer_name,
        v.plate_number,
        v.make_model
      FROM invoices i
      JOIN work_orders wo ON wo.id = i.work_order_id
      JOIN customers c ON c.id = wo.customer_id
      JOIN vehicles v ON v.id = wo.vehicle_id
      ${whereClause}
      ORDER BY i.created_at DESC, i.rowid DESC
      LIMIT 300
    `)
    .all(...params)
    .map((row) => ({
      ...row,
      wo_qc_passed: row.wo_qc_passed === 1,
    }));
}

export function getInvoiceDetail(db, actor, invoiceId) {
  requirePermission(actor, "invoices:read");
  if (typeof invoiceId !== "string" || !invoiceId.trim()) {
    throw new OsError(400, "INVALID_INVOICE_ID", "ID invoice tidak valid.");
  }
  return buildInvoiceDetailFromDb(db, invoiceId.trim());
}

export function updateDraftInvoice(db, actor, invoiceId, input = {}) {
  requirePermission(actor, "invoices:write");
  if (typeof invoiceId !== "string" || !invoiceId.trim()) {
    throw new OsError(400, "INVALID_INVOICE_ID", "ID invoice tidak valid.");
  }

  const { lines, subtotalIdr } = validateDraftLines(input.lines);
  const discountIdr = validateNonNegativeInt(input.discountIdr, "Diskon", 0);
  const taxIdr = validateNonNegativeInt(input.taxIdr, "Pajak", 0);
  if (discountIdr > subtotalIdr) {
    throw new OsError(
      400,
      "INVALID_DISCOUNT",
      "Diskon tidak boleh melebihi subtotal invoice.",
    );
  }
  const totalIdr = subtotalIdr - discountIdr + taxIdr;
  if (!Number.isSafeInteger(totalIdr) || totalIdr < 0) {
    throw new OsError(
      400,
      "INVALID_AMOUNT",
      "Total invoice berada di luar rentang integer yang aman.",
    );
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM invoices WHERE id = ?")
      .get(invoiceId.trim());
    if (!existing) {
      throw new OsError(404, "INVOICE_NOT_FOUND", "Invoice tidak ditemukan.");
    }
    if (existing.status !== "draft") {
      throw new OsError(
        409,
        "INVOICE_IMMUTABLE",
        "Invoice yang sudah final atau void tidak dapat diubah. Gunakan prosedur void/koreksi.",
      );
    }

    const externalPosReference =
      input.externalPosReference !== undefined
        ? normalizeText(input.externalPosReference, "Referensi POS eksternal", {
            maxLen: 120,
          })
        : existing.external_pos_reference || "";

    const timestamp = nowIso();
    db.prepare("DELETE FROM invoice_lines WHERE invoice_id = ?").run(
      existing.id,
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
        existing.id,
        idx,
        line.description,
        line.quantity,
        line.unitPriceIdr,
        line.lineTotalIdr,
        timestamp,
      );
    }

    db.prepare(`
      UPDATE invoices
      SET subtotal_idr = ?,
          discount_idr = ?,
          tax_idr = ?,
          total_idr = ?,
          balance_idr = ?,
          external_pos_reference = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      subtotalIdr,
      discountIdr,
      taxIdr,
      totalIdr,
      totalIdr,
      externalPosReference,
      timestamp,
      existing.id,
    );

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "invoice.draft_update",
      entityType: "invoice",
      entityId: existing.id,
      metadata: {
        subtotalIdr,
        discountIdr,
        taxIdr,
        totalIdr,
        lineCount: lines.length,
        hasExternalPosReference: Boolean(externalPosReference),
      },
    });

    return buildInvoiceDetailFromDb(db, existing.id);
  });
}

function allocateNextInvoiceNumber(db, issuedAtIso) {
  const yearMonth = toWibDateString(issuedAtIso).slice(0, 7).replace("-", "");
  const seqRow = db
    .prepare(`
      INSERT INTO invoice_sequences (year_month, last_seq, updated_at)
      VALUES (?, 1, ?)
      ON CONFLICT(year_month) DO UPDATE
      SET last_seq = last_seq + 1,
          updated_at = excluded.updated_at
      RETURNING last_seq
    `)
    .get(yearMonth, issuedAtIso);
  const seq = Number(seqRow.last_seq);
  return `INV-PW-${yearMonth}-${String(seq).padStart(4, "0")}`;
}

export function finalizeInvoice(db, actor, invoiceId) {
  requirePermission(actor, "invoices:write");
  if (typeof invoiceId !== "string" || !invoiceId.trim()) {
    throw new OsError(400, "INVALID_INVOICE_ID", "ID invoice tidak valid.");
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM invoices WHERE id = ?")
      .get(invoiceId.trim());
    if (!existing) {
      throw new OsError(404, "INVOICE_NOT_FOUND", "Invoice tidak ditemukan.");
    }
    if (existing.status !== "draft") {
      throw new OsError(
        409,
        "INVOICE_IMMUTABLE",
        "Hanya invoice draft yang dapat difinalisasi.",
      );
    }

    const workOrder = db
      .prepare("SELECT * FROM work_orders WHERE id = ?")
      .get(existing.work_order_id);
    if (!workOrder) {
      throw new OsError(
        404,
        "WORK_ORDER_NOT_FOUND",
        "Work Order terkait invoice tidak ditemukan.",
      );
    }
    if (workOrder.status === "cancelled") {
      throw new OsError(
        409,
        "INVALID_STATUS_TRANSITION",
        "Invoice dari Work Order yang dibatalkan tidak dapat difinalisasi.",
      );
    }
    if (
      workOrder.qc_passed !== 1 ||
      (workOrder.status !== "qc" &&
        workOrder.status !== "ready" &&
        workOrder.status !== "handed_over")
    ) {
      throw new OsError(
        400,
        "QC_REQUIRED",
        "Invoice final hanya dapat diterbitkan setelah QC Work Order lulus dan tidak sedang dikerjakan ulang.",
      );
    }

    const lines = db
      .prepare(
        "SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY position ASC",
      )
      .all(existing.id);
    if (lines.length === 0) {
      throw new OsError(
        400,
        "EMPTY_INVOICE",
        "Invoice tidak memiliki item untuk difinalisasi.",
      );
    }

    const customer = db
      .prepare(
        "SELECT id, full_name, phone_display, email FROM customers WHERE id = ?",
      )
      .get(workOrder.customer_id);
    const vehicle = db
      .prepare(
        "SELECT id, plate_number, make_model, color, year FROM vehicles WHERE id = ?",
      )
      .get(workOrder.vehicle_id);

    const issuedAt = nowIso();
    const invoiceNumber = allocateNextInvoiceNumber(db, issuedAt);
    const snapshot = {
      invoice_number: invoiceNumber,
      issued_at: issuedAt,
      external_pos_reference: existing.external_pos_reference || "",
      subtotal_idr: existing.subtotal_idr,
      discount_idr: existing.discount_idr,
      tax_idr: existing.tax_idr,
      total_idr: existing.total_idr,
      lines: lines.map((line) => ({
        id: line.id,
        position: line.position,
        description: line.description,
        quantity: line.quantity,
        unit_price_idr: line.unit_price_idr,
        line_total_idr: line.line_total_idr,
      })),
      workOrder: {
        id: workOrder.id,
        wo_number: workOrder.wo_number,
        service_summary: workOrder.service_summary,
        qc_at: workOrder.qc_at ?? null,
      },
      customer: customer || null,
      vehicle: vehicle || null,
    };

    db.prepare(`
      UPDATE invoices
      SET invoice_number = ?,
          status = 'final',
          final_snapshot_json = ?,
          issued_by_user_id = ?,
          issued_at = ?,
          paid_idr = 0,
          balance_idr = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      invoiceNumber,
      JSON.stringify(snapshot),
      actor.id,
      issuedAt,
      existing.total_idr,
      issuedAt,
      existing.id,
    );

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "invoice.finalize",
      entityType: "invoice",
      entityId: existing.id,
      metadata: {
        invoiceNumber,
        workOrderId: workOrder.id,
        totalIdr: existing.total_idr,
      },
    });

    return buildInvoiceDetailFromDb(db, existing.id);
  });
}

export function voidInvoice(db, actor, invoiceId, input = {}) {
  requirePermission(actor, "invoices:void");
  if (typeof invoiceId !== "string" || !invoiceId.trim()) {
    throw new OsError(400, "INVALID_INVOICE_ID", "ID invoice tidak valid.");
  }
  const reason = normalizeText(input.reason, "Alasan void invoice", {
    required: true,
    minLen: 3,
    maxLen: 500,
  });
  const createReplacementDraft = input.createReplacementDraft === true;

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM invoices WHERE id = ?")
      .get(invoiceId.trim());
    if (!existing) {
      throw new OsError(404, "INVOICE_NOT_FOUND", "Invoice tidak ditemukan.");
    }
    if (existing.status === "void") {
      throw new OsError(
        409,
        "INVOICE_ALREADY_VOID",
        "Invoice sudah berstatus void.",
      );
    }

    const validPaymentSum = Number(
      db
        .prepare(
          "SELECT COALESCE(SUM(amount_idr), 0) AS total FROM payments WHERE invoice_id = ? AND status = 'valid'",
        )
        .get(existing.id)?.total ?? 0,
    );
    if (validPaymentSum > 0) {
      throw new OsError(
        409,
        "INVOICE_HAS_VALID_PAYMENTS",
        "Void pembayaran valid terlebih dahulu sebelum melakukan void pada invoice ini.",
      );
    }

    const timestamp = nowIso();
    db.prepare(`
      UPDATE invoices
      SET status = 'void',
          paid_idr = 0,
          balance_idr = 0,
          void_reason = ?,
          voided_by_user_id = ?,
          voided_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(reason, actor.id, timestamp, timestamp, existing.id);

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "invoice.void",
      entityType: "invoice",
      entityId: existing.id,
      metadata: {
        invoiceNumber: existing.invoice_number,
        previousStatus: existing.status,
        reason,
        createReplacementDraft,
      },
    });

    let replacementDraft = null;
    if (createReplacementDraft) {
      const existingLines = db
        .prepare(
          "SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY position ASC",
        )
        .all(existing.id);
      const newId = randomUUID();
      db.prepare(`
        INSERT INTO invoices (
          id, work_order_id, correction_of_invoice_id, invoice_number,
          status, external_pos_reference,
          subtotal_idr, discount_idr, tax_idr, total_idr, paid_idr, balance_idr,
          final_snapshot_json, issued_by_user_id, issued_at,
          void_reason, voided_by_user_id, voided_at,
          created_at, updated_at
        )
        VALUES (?, ?, ?, NULL, 'draft', ?, ?, ?, ?, ?, 0, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?)
      `).run(
        newId,
        existing.work_order_id,
        existing.id,
        existing.external_pos_reference || "",
        existing.subtotal_idr,
        existing.discount_idr,
        existing.tax_idr,
        existing.total_idr,
        existing.total_idr,
        timestamp,
        timestamp,
      );

      const insertLine = db.prepare(`
        INSERT INTO invoice_lines (
          id, invoice_id, position, description, quantity, unit_price_idr, line_total_idr, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const line of existingLines) {
        insertLine.run(
          randomUUID(),
          newId,
          line.position,
          line.description,
          line.quantity,
          line.unit_price_idr,
          line.line_total_idr,
          timestamp,
        );
      }

      recordAudit(db, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "invoice.draft_create",
        entityType: "invoice",
        entityId: newId,
        metadata: {
          workOrderId: existing.work_order_id,
          correctionOfInvoiceId: existing.id,
        },
      });

      replacementDraft = buildInvoiceDetailFromDb(db, newId);
    }

    return {
      voided: buildInvoiceDetailFromDb(db, existing.id),
      replacementDraft,
    };
  });
}

export function recalculateInvoiceBalance(db, invoiceId) {
  const invoice = db
    .prepare("SELECT * FROM invoices WHERE id = ?")
    .get(invoiceId);
  if (!invoice) {
    throw new OsError(404, "INVOICE_NOT_FOUND", "Invoice tidak ditemukan.");
  }

  const paidIdr = Number(
    db
      .prepare(
        "SELECT COALESCE(SUM(amount_idr), 0) AS total FROM payments WHERE invoice_id = ? AND status = 'valid'",
      )
      .get(invoice.id)?.total ?? 0,
  );
  const balanceIdr =
    invoice.status === "void" ? 0 : Math.max(0, invoice.total_idr - paidIdr);
  const updatedAt = nowIso();

  db.prepare(`
    UPDATE invoices
    SET paid_idr = ?, balance_idr = ?, updated_at = ?
    WHERE id = ?
  `).run(paidIdr, balanceIdr, updatedAt, invoice.id);

  return db.prepare("SELECT * FROM invoices WHERE id = ?").get(invoice.id);
}

export function recordPayment(db, actor, invoiceId, input = {}) {
  requirePermission(actor, "payments:write");
  if (typeof invoiceId !== "string" || !invoiceId.trim()) {
    throw new OsError(400, "INVALID_INVOICE_ID", "ID invoice tidak valid.");
  }

  const amountIdr = input.amountIdr;
  if (!Number.isSafeInteger(amountIdr) || amountIdr <= 0) {
    throw new OsError(
      400,
      "INVALID_AMOUNT",
      "Nominal pembayaran harus bilangan bulat IDR positif.",
    );
  }
  const method =
    typeof input.method === "string" ? input.method.trim().toLowerCase() : "";
  if (!PAYMENT_METHODS.has(method)) {
    throw new OsError(
      400,
      "INVALID_PAYMENT_METHOD",
      "Metode pembayaran harus cash, transfer, qris, card, atau other.",
    );
  }
  const idempotencyKey = normalizeText(input.idempotencyKey, "idempotencyKey", {
    required: true,
    minLen: 1,
    maxLen: 120,
  });
  const reference = normalizeText(input.reference, "Referensi pembayaran", {
    maxLen: 120,
  });
  const paidAt = normalizeOptionalIso(input.paidAt, "Waktu pembayaran");

  try {
    return withTransaction(db, () => {
      const duplicate = db
        .prepare("SELECT id FROM payments WHERE idempotency_key = ?")
        .get(idempotencyKey);
      if (duplicate) {
        throw new OsError(
          409,
          "DUPLICATE_PAYMENT",
          "Pembayaran dengan kunci idempotensi ini sudah pernah tercatat.",
        );
      }

      const invoice = db
        .prepare("SELECT * FROM invoices WHERE id = ?")
        .get(invoiceId.trim());
      if (!invoice) {
        throw new OsError(404, "INVOICE_NOT_FOUND", "Invoice tidak ditemukan.");
      }
      if (invoice.status !== "final") {
        throw new OsError(
          400,
          "INVOICE_NOT_FINAL",
          "Pembayaran hanya dapat dicatat pada invoice final (bukan draft atau void).",
        );
      }

      const paidSoFar = Number(
        db
          .prepare(
            "SELECT COALESCE(SUM(amount_idr), 0) AS total FROM payments WHERE invoice_id = ? AND status = 'valid'",
          )
          .get(invoice.id)?.total ?? 0,
      );
      if (
        !Number.isSafeInteger(paidSoFar + amountIdr) ||
        paidSoFar + amountIdr > invoice.total_idr
      ) {
        throw new OsError(
          400,
          "OVERPAYMENT_REJECTED",
          "Nominal pembayaran melebihi sisa tagihan invoice.",
        );
      }

      const paymentId = randomUUID();
      const createdAt = nowIso();
      db.prepare(`
        INSERT INTO payments (
          id, invoice_id, amount_idr, method, idempotency_key, reference,
          status, void_reason, voided_by_user_id, voided_at,
          paid_at, recorded_by_user_id, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 'valid', NULL, NULL, NULL, ?, ?, ?)
      `).run(
        paymentId,
        invoice.id,
        amountIdr,
        method,
        idempotencyKey,
        reference,
        paidAt,
        actor.id,
        createdAt,
      );

      const updatedInvoice = recalculateInvoiceBalance(db, invoice.id);
      const payment = db
        .prepare("SELECT * FROM payments WHERE id = ?")
        .get(paymentId);

      recordAudit(db, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "payment.record",
        entityType: "payment",
        entityId: paymentId,
        metadata: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoice_number,
          amountIdr,
          method,
          balanceAfterIdr: updatedInvoice.balance_idr,
        },
      });

      return { payment, invoice: updatedInvoice };
    });
  } catch (error) {
    if (error instanceof OsError) throw error;
    if (
      error instanceof Error &&
      /UNIQUE constraint failed.*idempotency_key/iu.test(error.message || "")
    ) {
      throw new OsError(
        409,
        "DUPLICATE_PAYMENT",
        "Pembayaran dengan kunci idempotensi ini sudah pernah tercatat.",
      );
    }
    throw error;
  }
}

export function voidPayment(db, actor, paymentId, input = {}) {
  requirePermission(actor, "payments:void");
  if (typeof paymentId !== "string" || !paymentId.trim()) {
    throw new OsError(400, "INVALID_PAYMENT_ID", "ID pembayaran tidak valid.");
  }
  const reason = normalizeText(input.reason, "Alasan void pembayaran", {
    required: true,
    minLen: 3,
    maxLen: 500,
  });

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM payments WHERE id = ?")
      .get(paymentId.trim());
    if (!existing) {
      throw new OsError(
        404,
        "PAYMENT_NOT_FOUND",
        "Pembayaran tidak ditemukan.",
      );
    }
    if (existing.status === "voided") {
      throw new OsError(
        409,
        "PAYMENT_ALREADY_VOID",
        "Pembayaran sudah berstatus voided.",
      );
    }

    const voidedAt = nowIso();
    db.prepare(`
      UPDATE payments
      SET status = 'voided',
          void_reason = ?,
          voided_by_user_id = ?,
          voided_at = ?
      WHERE id = ?
    `).run(reason, actor.id, voidedAt, existing.id);

    const updatedInvoice = recalculateInvoiceBalance(db, existing.invoice_id);
    const updatedPayment = db
      .prepare("SELECT * FROM payments WHERE id = ?")
      .get(existing.id);

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "payment.void",
      entityType: "payment",
      entityId: existing.id,
      metadata: {
        invoiceId: existing.invoice_id,
        invoiceNumber: updatedInvoice.invoice_number,
        amountIdr: existing.amount_idr,
        reason,
        balanceAfterIdr: updatedInvoice.balance_idr,
      },
    });

    return { payment: updatedPayment, invoice: updatedInvoice };
  });
}

export function listPayments(db, actor, filter = {}) {
  requirePermission(actor, "payments:read");
  const conditions = [];
  const params = [];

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
    if (fromIso) {
      conditions.push("p.paid_at >= ?");
      params.push(fromIso);
    }
    if (toIso) {
      conditions.push("p.paid_at <= ?");
      params.push(toIso);
    }
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  return db
    .prepare(`
      SELECT
        p.*,
        i.invoice_number,
        i.status AS invoice_status,
        u.name AS recorded_by_name,
        u.email AS recorded_by_email
      FROM payments p
      JOIN invoices i ON i.id = p.invoice_id
      LEFT JOIN users u ON u.id = p.recorded_by_user_id
      ${whereClause}
      ORDER BY p.paid_at DESC, p.rowid DESC
      LIMIT 300
    `)
    .all(...params);
}
