import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { listAuditLogs } from "../src/os/audit.mjs";
import { createBackup, verifyBackupFile } from "../src/os/backup.mjs";
import {
  createGuestBooking,
  createWalkInBooking,
  transitionBooking,
} from "../src/os/bookings.mjs";
import {
  addVehicle,
  createCustomer,
  getCustomerDetail,
} from "../src/os/customers.mjs";
import { openDatabase } from "../src/os/db.mjs";
import {
  finalizeInvoice,
  getInvoiceDetail,
  listInvoices,
  recalculateInvoiceBalance,
  recordPayment,
  updateDraftInvoice,
  voidInvoice,
  voidPayment,
} from "../src/os/invoices.mjs";
import { SERVICE_WORKFLOWS } from "../src/os/operations-profile.mjs";
import {
  renderInvoicePdfBuffer,
  renderInvoicePrintHtml,
} from "../src/os/pdf.mjs";
import { createOsContext } from "../src/os/router.mjs";
import { toWibDateString } from "../src/os/time.mjs";
import {
  approveWorkOrderJob,
  checkInWorkOrder,
  getWorkOrderById,
  handoverWorkOrder,
  listWorkOrders,
  recordWorkOrderQc,
  updateWorkOrderStatus,
} from "../src/os/work-orders.mjs";
import { createRequestHandler, resetRateLimiter } from "../src/server-app.mjs";

const capsuleDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const distDir = path.join(capsuleDir, "dist");

async function loginCookie(baseUrl, email, password = "ProperworksDemo2026!") {
  const res = await fetch(`${baseUrl}/api/os/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie");
  return setCookie.split(";")[0];
}

function futureWibDate(daysAhead) {
  return toWibDateString(
    new Date(Date.now() + daysAhead * 86_400_000).toISOString(),
  );
}

function getSeededActors(db) {
  const rows = db
    .prepare("SELECT id, email, name, role, active FROM users")
    .all();
  const byRole = {};
  for (const row of rows) {
    byRole[row.role] = { ...row, active: row.active === 1 };
  }
  return byRole;
}

function seedConfirmedBooking(db, staff, serviceCode = "PW-COAT") {
  const service = db
    .prepare("SELECT * FROM services WHERE code = ?")
    .get(serviceCode);
  assert.ok(service, `Missing seeded service ${serviceCode}`);

  const customer = createCustomer(db, staff, {
    fullName: "Budi Santoso",
    phone: "0812-3000-4000",
    email: "budi@example.test",
  });
  const vehicle = addVehicle(db, staff, customer.id, {
    plateNumber: "AG 1234 PW",
    makeModel: "Toyota Innova Zenix",
    color: "Hitam",
  });
  const guest = createGuestBooking(db, {
    name: customer.full_name,
    phone: customer.phone_display,
    email: customer.email,
    contactPreference: "whatsapp",
    serviceName: service.name,
    preferredDate: futureWibDate(2),
    preferredTime: "10:00",
    vehicleCount: 1,
    notes: "Innova Zenix hitam — data sintetis",
  });
  const confirmed = transitionBooking(db, staff, guest.id, {
    action: "confirm",
    expectedVersion: 1,
    customerId: customer.id,
    vehicleId: vehicle.id,
    confirmedDate: futureWibDate(2),
    confirmedTime: "10:00",
    estimatedEndDate: futureWibDate(3),
    estimatedEndTime: "16:00",
  });
  return { service, customer, vehicle, booking: confirmed };
}

test("Task 1 (U07/D27): confirming a booking creates zero work_orders and zero invoices", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    seedConfirmedBooking(db, staff, "PW-WASH");

    const woCount = db.prepare("SELECT COUNT(*) AS n FROM work_orders").get().n;
    const invCount = db.prepare("SELECT COUNT(*) AS n FROM invoices").get().n;
    assert.equal(woCount, 0);
    assert.equal(invCount, 0);
  } finally {
    db.close();
  }
});

test("Task 1 (U07): checkInWorkOrder is idempotent per bookingId & idempotencyKey and creates 1 WO + 1 draft invoice", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const { service, booking } = seedConfirmedBooking(db, staff, "PW-COAT");

    const first = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-1",
    });
    assert.equal(first.created, true);
    assert.equal(first.workOrder.status, "checked_in");
    assert.match(first.workOrder.wo_number, /^WO-PW-/u);
    assert.equal(first.draftInvoice.status, "draft");
    assert.equal(first.draftInvoice.invoice_number, null);
    assert.equal(first.draftInvoice.total_idr, service.estimated_price_idr);
    assert.equal(first.draftInvoice.balance_idr, service.estimated_price_idr);
    assert.equal(first.draftInvoice.paid_idr, 0);

    const bookingRow = db
      .prepare("SELECT status FROM bookings WHERE id = ?")
      .get(booking.id);
    assert.equal(bookingRow.status, "checked_in");

    // Default QC checklist seeded from SERVICE_WORKFLOWS.coating (5 stages)
    const checklist = JSON.parse(first.workOrder.qc_checklist_json);
    assert.equal(checklist.length, SERVICE_WORKFLOWS.coating.stages.length);
    assert.deepEqual(
      checklist.map((entry) => entry.item),
      [...SERVICE_WORKFLOWS.coating.stages],
    );

    // Repeat with same bookingId (even with a different idempotencyKey)
    const secondByBooking = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-other",
    });
    assert.equal(secondByBooking.created, false);
    assert.equal(secondByBooking.workOrder.id, first.workOrder.id);
    assert.equal(secondByBooking.draftInvoice.id, first.draftInvoice.id);

    // Repeat with same idempotencyKey
    const secondByKey = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-1",
    });
    assert.equal(secondByKey.created, false);
    assert.equal(secondByKey.workOrder.id, first.workOrder.id);
    assert.equal(secondByKey.draftInvoice.id, first.draftInvoice.id);

    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM work_orders").get().n,
      1,
    );
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM invoices").get().n, 1);

    const logs = listAuditLogs(db, { limit: 20 });
    assert.ok(logs.some((log) => log.action === "work_order.checkin"));
    assert.ok(logs.some((log) => log.action === "invoice.draft_create"));
  } finally {
    db.close();
  }
});

test("Task 1: Wash (7), Coating (5), PPF (5) seed default QC checklists from SERVICE_WORKFLOWS; Detailing seeds empty list", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const customer = createCustomer(db, staff, {
      fullName: "Dewi Lestari",
      phone: "0813-1111-2222",
    });
    const vehicle = addVehicle(db, staff, customer.id, {
      plateNumber: "AG 5678 DL",
      makeModel: "Honda HR-V",
    });

    for (const [code, expectedLen] of [
      ["PW-WASH", 7],
      ["PW-COAT", 5],
      ["PW-PPF", 5],
      ["PW-DETAIL", 0],
    ]) {
      const svc = db
        .prepare("SELECT id FROM services WHERE code = ?")
        .get(code);
      const result = checkInWorkOrder(db, staff, {
        customerId: customer.id,
        vehicleId: vehicle.id,
        serviceId: svc.id,
        idempotencyKey: `chk-wf-${code}`,
      });
      const checklist = JSON.parse(result.workOrder.qc_checklist_json);
      assert.equal(
        checklist.length,
        expectedLen,
        `Unexpected checklist length for ${code}`,
      );
    }
  } finally {
    db.close();
  }
});

test("Task 1 (U07): enforces approval gate, QC gate, technician RBAC, and handover audit", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);
    const { booking, customer } = seedConfirmedBooking(db, staff, "PW-WASH");
    const { workOrder } = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-flow-1",
    });

    // Moving checked_in -> in_progress before job approval fails
    assert.throws(
      () =>
        updateWorkOrderStatus(db, staff, workOrder.id, {
          status: "in_progress",
        }),
      (err) => err.statusCode === 400 && err.code === "APPROVAL_REQUIRED",
    );

    // Technician cannot approve job
    assert.throws(
      () =>
        approveWorkOrderJob(db, technician, workOrder.id, {
          approvedByName: "Budi",
        }),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    const approved = approveWorkOrderJob(db, staff, workOrder.id, {
      approvedByName: "Budi Santoso",
      note: "Disetujui via tatap muka",
    });
    assert.equal(approved.job_approved, true);
    assert.equal(approved.approved_by_name, "Budi Santoso");

    // Technician sees redacted WO detail (no customer phone/email, no invoiceSummary)
    const techDetail = getWorkOrderById(db, technician, workOrder.id);
    assert.equal(techDetail.customer, null);
    assert.equal(techDetail.invoiceSummary, null);

    const techList = listWorkOrders(db, technician);
    assert.equal(techList.length, 1);
    assert.equal(techList[0].customer_phone, undefined);
    assert.equal(techList[0].customer_name, undefined);

    // Technician progresses in_progress -> qc
    const inProg = updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "in_progress",
    });
    assert.equal(inProg.status, "in_progress");

    const inQc = updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "qc",
    });
    assert.equal(inQc.status, "qc");

    // Moving qc -> ready without qc_passed === 1 fails
    assert.throws(
      () =>
        updateWorkOrderStatus(db, technician, workOrder.id, {
          status: "ready",
        }),
      (err) => err.statusCode === 400 && err.code === "QC_REQUIRED",
    );

    // Record QC passing all stages
    const qced = recordWorkOrderQc(db, technician, workOrder.id, {
      passed: true,
      checklist: SERVICE_WORKFLOWS.wash.stages.map((item) => ({
        item,
        passed: true,
      })),
      notes: "Semua tahap wash bersih",
    });
    assert.equal(qced.qc_passed, true);

    const ready = updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "ready",
    });
    assert.equal(ready.status, "ready");

    // Technician cannot hand over vehicle
    assert.throws(
      () =>
        handoverWorkOrder(db, technician, workOrder.id, {
          receiverName: "Budi Santoso",
        }),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    const handed = handoverWorkOrder(db, staff, workOrder.id, {
      receiverName: "Budi Santoso",
      notes: "Kunci diserahkan lengkap",
    });
    assert.equal(handed.status, "handed_over");
    assert.ok(handed.handed_over_at);
    assert.equal(handed.handover_receiver_name, "Budi Santoso");

    const customerDetail = getCustomerDetail(db, staff, customer.id);
    assert.equal(customerDetail.workOrders.length, 1);
    assert.equal(customerDetail.workOrders[0].id, workOrder.id);
  } finally {
    db.close();
  }
});

test("Task 1: direct walk-in check-in with initialLineItems is atomic and idempotent", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const customer = createCustomer(db, staff, {
      fullName: "Andi Wijaya",
      phone: "0815-9999-8888",
    });
    const vehicle = addVehicle(db, staff, customer.id, {
      plateNumber: "AG 7777 AW",
      makeModel: "Mitsubishi Pajero Sport",
    });

    const first = checkInWorkOrder(db, staff, {
      customerId: customer.id,
      vehicleId: vehicle.id,
      serviceSummary: "Detailing Interior & Exterior",
      idempotencyKey: "walkin-wo-1",
      initialLineItems: [
        {
          description: "Detailing Exterior",
          quantity: 1,
          unitPriceIdr: 800_000,
        },
        {
          description: "Detailing Interior",
          quantity: 1,
          unitPriceIdr: 400_000,
        },
      ],
    });
    assert.equal(first.created, true);
    assert.equal(first.workOrder.booking_id, null);
    assert.equal(first.draftInvoice.subtotal_idr, 1_200_000);
    assert.equal(first.draftInvoice.total_idr, 1_200_000);

    const retry = checkInWorkOrder(db, staff, {
      customerId: customer.id,
      vehicleId: vehicle.id,
      serviceSummary: "Detailing Interior & Exterior",
      idempotencyKey: "walkin-wo-1",
    });
    assert.equal(retry.created, false);
    assert.equal(retry.workOrder.id, first.workOrder.id);
    assert.equal(retry.draftInvoice.id, first.draftInvoice.id);
  } finally {
    db.close();
  }
});

test("Task 1: booking check-in rejects incomplete walk-in booking lacking vehicleId", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const walkIn = createWalkInBooking(db, staff, {
      customer: { fullName: "Sari", phone: "0812-8888-7777" },
      serviceName: "Premium Wash",
      startDate: futureWibDate(1),
      startTime: "09:00",
      estimatedEndDate: futureWibDate(1),
      estimatedEndTime: "11:00",
    });
    assert.throws(
      () =>
        checkInWorkOrder(db, staff, {
          bookingId: walkIn.id,
          idempotencyKey: "chk-missing-veh",
        }),
      (err) => err.statusCode === 400 && err.code === "BOOKING_INCOMPLETE",
    );
  } finally {
    db.close();
  }
});

test("Task 1: verifyBackupFile validates v4 tables and external_pos_reference while remaining backward-compatible with v3", async () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "pw-v4-bak-"));
  try {
    const dbPath = path.join(tmpDir, "properworks.sqlite");
    const db = openDatabase({ dbPath, seed: true });
    const { owner } = getSeededActors(db);
    const created = await createBackup(db, dbPath, owner);
    const backupPath = path.join(tmpDir, "backups", created.filename);
    verifyBackupFile(backupPath);
    db.close();

    // Corrupt v4 backup by dropping payments
    const badPath = path.join(tmpDir, "bad-v4.sqlite");
    const badDb = new DatabaseSync(backupPath);
    badDb.exec(`VACUUM INTO '${badPath.replaceAll("'", "''")}'`);
    badDb.close();
    const editBad = new DatabaseSync(badPath);
    editBad.exec("DROP TABLE payments;");
    editBad.close();
    assert.throws(
      () => verifyBackupFile(badPath),
      (err) => err.statusCode === 400 && err.code === "INVALID_BACKUP",
    );

    // Simulated v3 backup (no v4 tables, max_version = 3) remains valid
    const v3Path = path.join(tmpDir, "legacy-v3.sqlite");
    const srcDb = new DatabaseSync(backupPath);
    srcDb.exec(`VACUUM INTO '${v3Path.replaceAll("'", "''")}'`);
    srcDb.close();
    const editV3 = new DatabaseSync(v3Path);
    editV3.exec(`
      DROP TABLE payments;
      DROP TABLE invoice_lines;
      DROP TABLE invoice_sequences;
      DROP TABLE invoices;
      DROP TABLE work_orders;
      DELETE FROM schema_migrations WHERE version >= 4;
    `);
    editV3.close();
    verifyBackupFile(v3Path);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Task 2 (U08): updateDraftInvoice computes exact integer IDR totals, persists externalPosReference, and rejects invalid money", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const { booking } = seedConfirmedBooking(db, staff, "PW-COAT");
    const { draftInvoice } = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-inv-1",
    });

    const updated = updateDraftInvoice(db, staff, draftInvoice.id, {
      lines: [
        {
          description: "Detailing Exterior (Special) \\ Notes",
          quantity: 1,
          unitPriceIdr: 1_200_000,
        },
      ],
      discountIdr: 200_000,
      taxIdr: 0,
      externalPosReference: "POS-2026-0091",
    });

    assert.equal(updated.invoice.subtotal_idr, 1_200_000);
    assert.equal(updated.invoice.discount_idr, 200_000);
    assert.equal(updated.invoice.tax_idr, 0);
    assert.equal(updated.invoice.total_idr, 1_000_000);
    assert.equal(updated.invoice.balance_idr, 1_000_000);
    assert.equal(updated.invoice.external_pos_reference, "POS-2026-0091");

    assert.throws(
      () =>
        updateDraftInvoice(db, staff, draftInvoice.id, {
          lines: [{ description: "Neg", quantity: 1, unitPriceIdr: -500 }],
        }),
      (err) => err.statusCode === 400,
    );
    assert.throws(
      () =>
        updateDraftInvoice(db, staff, draftInvoice.id, {
          lines: [{ description: "Float", quantity: 1, unitPriceIdr: 100.5 }],
        }),
      (err) => err.statusCode === 400,
    );
    assert.throws(
      () =>
        updateDraftInvoice(db, staff, draftInvoice.id, {
          lines: [{ description: "Valid", quantity: 1, unitPriceIdr: 100_000 }],
          discountIdr: 150_000,
        }),
      (err) => err.statusCode === 400,
    );
  } finally {
    db.close();
  }
});

test("Task 2 (U08): finalizeInvoice requires qc_passed = 1, issues monotonic INV-PW-YYYYMM-XXXX, locks immutable snapshot", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);
    const { booking: b1, customer: c1 } = seedConfirmedBooking(
      db,
      staff,
      "PW-COAT",
    );
    const { workOrder: wo1, draftInvoice: inv1 } = checkInWorkOrder(db, staff, {
      bookingId: b1.id,
      idempotencyKey: "chk-fin-1",
    });

    updateDraftInvoice(db, staff, inv1.id, {
      lines: [
        {
          description: "Detailing Exterior",
          quantity: 1,
          unitPriceIdr: 1_200_000,
        },
      ],
      discountIdr: 200_000,
      taxIdr: 0,
      externalPosReference: "POS-001",
    });

    // Premature finalize before QC fails
    assert.throws(
      () => finalizeInvoice(db, staff, inv1.id),
      (err) => err.statusCode === 400 && err.code === "QC_REQUIRED",
    );

    // Approve -> in_progress -> qc (passed)
    approveWorkOrderJob(db, staff, wo1.id, { approvedByName: "Budi" });
    updateWorkOrderStatus(db, technician, wo1.id, { status: "in_progress" });
    recordWorkOrderQc(db, technician, wo1.id, {
      passed: true,
      checklist: SERVICE_WORKFLOWS.coating.stages.map((item) => ({
        item,
        passed: true,
      })),
    });

    const fin1 = finalizeInvoice(db, staff, inv1.id);
    assert.equal(fin1.invoice.status, "final");
    assert.match(fin1.invoice.invoice_number, /^INV-PW-\d{6}-0001$/u);
    assert.ok(fin1.invoice.final_snapshot_json);

    // Mutating CRM name does NOT change final invoice snapshot view
    db.prepare("UPDATE customers SET full_name = ? WHERE id = ?").run(
      "Nama Diubah Setelah Final",
      c1.id,
    );
    const reloaded = getInvoiceDetail(db, staff, inv1.id);
    assert.equal(reloaded.customer.full_name, "Budi Santoso");

    // Post-final edits are forbidden
    assert.throws(
      () =>
        updateDraftInvoice(db, staff, inv1.id, {
          lines: [{ description: "Tamper", quantity: 1, unitPriceIdr: 50_000 }],
        }),
      (err) => err.statusCode === 409 && err.code === "INVOICE_IMMUTABLE",
    );

    // Second finalized invoice gets monotonic sequence 0002
    const c2 = createCustomer(db, staff, {
      fullName: "Rina Sari",
      phone: "0812-4444-5555",
    });
    const v2 = addVehicle(db, staff, c2.id, {
      plateNumber: "AG 2222 RS",
      makeModel: "Honda Civic",
    });
    const { workOrder: wo2, draftInvoice: inv2 } = checkInWorkOrder(db, staff, {
      customerId: c2.id,
      vehicleId: v2.id,
      serviceSummary: "Detailing",
      idempotencyKey: "chk-fin-2",
    });
    approveWorkOrderJob(db, staff, wo2.id, { approvedByName: "Rina" });
    updateWorkOrderStatus(db, technician, wo2.id, { status: "in_progress" });
    recordWorkOrderQc(db, technician, wo2.id, { passed: true, checklist: [] });
    const fin2 = finalizeInvoice(db, staff, inv2.id);
    assert.match(fin2.invoice.invoice_number, /^INV-PW-\d{6}-0002$/u);

    assert.equal(listInvoices(db, staff, { status: "final" }).length, 2);
  } finally {
    db.close();
  }
});

test("Task 2 (U08): voidInvoice is owner-only, requires reason, preserves record, and creates replacement draft via partial unique index", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { owner, staff, technician } = getSeededActors(db);
    const { booking } = seedConfirmedBooking(db, staff, "PW-WASH");
    const { workOrder, draftInvoice } = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-void-1",
    });
    approveWorkOrderJob(db, staff, workOrder.id, { approvedByName: "Budi" });
    updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "in_progress",
    });
    recordWorkOrderQc(db, technician, workOrder.id, {
      passed: true,
      checklist: SERVICE_WORKFLOWS.wash.stages.map((item) => ({
        item,
        passed: true,
      })),
    });
    finalizeInvoice(db, staff, draftInvoice.id);

    // Staff denied
    assert.throws(
      () =>
        voidInvoice(db, staff, draftInvoice.id, {
          reason: "Salah item",
        }),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    // Owner empty reason denied
    assert.throws(
      () =>
        voidInvoice(db, owner, draftInvoice.id, {
          reason: "  ",
        }),
      (err) => err.statusCode === 400,
    );

    const result = voidInvoice(db, owner, draftInvoice.id, {
      reason: "Koreksi diskon pelanggan repeat",
      createReplacementDraft: true,
    });
    assert.equal(result.voided.invoice.status, "void");
    assert.equal(result.voided.invoice.balance_idr, 0);
    assert.ok(result.replacementDraft);
    assert.equal(result.replacementDraft.invoice.status, "draft");
    assert.equal(
      result.replacementDraft.invoice.correction_of_invoice_id,
      draftInvoice.id,
    );
    assert.equal(result.replacementDraft.invoice.work_order_id, workOrder.id);

    // Both rows exist in DB
    const count = db
      .prepare("SELECT COUNT(*) AS n FROM invoices WHERE work_order_id = ?")
      .get(workOrder.id).n;
    assert.equal(count, 2);
  } finally {
    db.close();
  }
});

test("Task 2 (U08): renderInvoicePdfBuffer outputs valid %PDF-1.4 and renderInvoicePrintHtml escapes XSS", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);
    const customer = createCustomer(db, staff, {
      fullName: '<script>alert("xss")</script> Budi — Putra',
      phone: "0812-3000-4000",
    });
    const vehicle = addVehicle(db, staff, customer.id, {
      plateNumber: "AG 9999 XX",
      makeModel: "Porsche 911 (Carrera)",
    });
    const { workOrder, draftInvoice } = checkInWorkOrder(db, staff, {
      customerId: customer.id,
      vehicleId: vehicle.id,
      serviceSummary: "Detailing",
      idempotencyKey: "chk-pdf-1",
    });
    updateDraftInvoice(db, staff, draftInvoice.id, {
      lines: [
        {
          description: "Detailing (Special) \\ Notes — Exterior",
          quantity: 1,
          unitPriceIdr: 1_000_000,
        },
      ],
      externalPosReference: "POS-<IMG>",
    });

    // Draft PDF has DRAFT watermark
    const draftPdf = renderInvoicePdfBuffer(
      getInvoiceDetail(db, staff, draftInvoice.id),
    );
    assert.ok(Buffer.isBuffer(draftPdf));
    const draftStr = draftPdf.toString("latin1");
    assert.ok(draftStr.startsWith("%PDF-1.4"));
    assert.ok(draftStr.trimEnd().endsWith("%%EOF"));
    assert.ok(draftStr.includes("DRAFT"));
    assert.ok(draftStr.includes("Rp1.000.000"));
    assert.ok(draftStr.includes("\\(Special\\) \\\\ Notes"));

    // Finalized PDF contains INV-PW- and no DRAFT watermark
    approveWorkOrderJob(db, staff, workOrder.id, { approvedByName: "Budi" });
    updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "in_progress",
    });
    recordWorkOrderQc(db, technician, workOrder.id, {
      passed: true,
      checklist: [],
    });
    const finalized = finalizeInvoice(db, staff, draftInvoice.id);
    const finalPdf = renderInvoicePdfBuffer(finalized);
    const finalStr = finalPdf.toString("latin1");
    assert.ok(finalStr.startsWith("%PDF-1.4"));
    assert.ok(finalStr.trimEnd().endsWith("%%EOF"));
    assert.ok(finalStr.includes("INV-PW-"));
    assert.ok(finalStr.includes("Rp1.000.000"));
    assert.ok(finalStr.includes("POS-<IMG>"));
    assert.ok(!finalStr.includes("BUKAN INVOICE FINAL"));

    // Printable HTML escapes XSS payloads
    const html = renderInvoicePrintHtml(finalized);
    assert.ok(!html.includes("<script>alert"));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes("POS-&lt;IMG&gt;"));
    assert.ok(html.includes(finalized.invoice.invoice_number));
    assert.ok(html.includes("Rp1.000.000"));
  } finally {
    db.close();
  }
});

test("Task 3 (U09): manual full/partial payments reject draft, duplicate key, overpay, invalid amounts, and owner void recalculates balance", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { owner, staff, technician } = getSeededActors(db);
    const { booking } = seedConfirmedBooking(db, staff, "PW-COAT");
    const { workOrder, draftInvoice } = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-pay-1",
    });
    updateDraftInvoice(db, staff, draftInvoice.id, {
      lines: [
        {
          description: "Detailing + Coating",
          quantity: 1,
          unitPriceIdr: 1_000_000,
        },
      ],
    });

    // Draft invoice payment rejected
    assert.throws(
      () =>
        recordPayment(db, staff, draftInvoice.id, {
          amountIdr: 400_000,
          method: "cash",
          idempotencyKey: "pay-draft",
        }),
      (err) => err.statusCode === 400 && err.code === "INVOICE_NOT_FINAL",
    );

    // Finalize after QC
    approveWorkOrderJob(db, staff, workOrder.id, { approvedByName: "Budi" });
    updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "in_progress",
    });
    recordWorkOrderQc(db, technician, workOrder.id, {
      passed: true,
      checklist: SERVICE_WORKFLOWS.coating.stages.map((item) => ({
        item,
        passed: true,
      })),
    });
    finalizeInvoice(db, staff, draftInvoice.id);

    // Invalid amounts rejected
    for (const badAmount of [0, -100, 50.5]) {
      assert.throws(
        () =>
          recordPayment(db, staff, draftInvoice.id, {
            amountIdr: badAmount,
            method: "cash",
            idempotencyKey: `pay-bad-${String(badAmount)}`,
          }),
        (err) => err.statusCode === 400 && err.code === "INVALID_AMOUNT",
      );
    }

    // Payment 1: Rp400.000
    const p1 = recordPayment(db, staff, draftInvoice.id, {
      amountIdr: 400_000,
      method: "cash",
      idempotencyKey: "pay-1",
      reference: "KAS-01",
    });
    assert.equal(p1.invoice.paid_idr, 400_000);
    assert.equal(p1.invoice.balance_idr, 600_000);

    // Duplicate retry rejected
    assert.throws(
      () =>
        recordPayment(db, staff, draftInvoice.id, {
          amountIdr: 400_000,
          method: "cash",
          idempotencyKey: "pay-1",
        }),
      (err) => err.statusCode === 409 && err.code === "DUPLICATE_PAYMENT",
    );
    assert.equal(
      db
        .prepare("SELECT paid_idr FROM invoices WHERE id = ?")
        .get(draftInvoice.id).paid_idr,
      400_000,
    );

    // Overpay rejected
    assert.throws(
      () =>
        recordPayment(db, staff, draftInvoice.id, {
          amountIdr: 700_000,
          method: "transfer",
          idempotencyKey: "pay-over",
        }),
      (err) => err.statusCode === 400 && err.code === "OVERPAYMENT_REJECTED",
    );
    assert.equal(
      db
        .prepare("SELECT paid_idr FROM invoices WHERE id = ?")
        .get(draftInvoice.id).paid_idr,
      400_000,
    );

    // Payment 2: Rp600.000
    const p2 = recordPayment(db, staff, draftInvoice.id, {
      amountIdr: 600_000,
      method: "transfer",
      idempotencyKey: "pay-2",
      reference: "TRF-02",
    });
    assert.equal(p2.invoice.paid_idr, 1_000_000);
    assert.equal(p2.invoice.balance_idr, 0);

    // Cannot void invoice while valid payments exist
    assert.throws(
      () =>
        voidInvoice(db, owner, draftInvoice.id, {
          reason: "Masih ada pembayaran valid",
        }),
      (err) =>
        err.statusCode === 409 && err.code === "INVOICE_HAS_VALID_PAYMENTS",
    );

    // Staff denied voidPayment
    assert.throws(
      () =>
        voidPayment(db, staff, p2.payment.id, {
          reason: "Salah nominal transfer",
        }),
      (err) => err.statusCode === 403 && err.code === "FORBIDDEN",
    );

    // Owner voidPayment recalculates balance deterministically
    const voided = voidPayment(db, owner, p2.payment.id, {
      reason: "Salah nominal transfer",
    });
    assert.equal(voided.payment.status, "voided");
    assert.equal(voided.invoice.paid_idr, 400_000);
    assert.equal(voided.invoice.balance_idr, 600_000);

    // Manual recalculate matches
    const recalc = recalculateInvoiceBalance(db, draftInvoice.id);
    assert.equal(recalc.paid_idr, 400_000);
    assert.equal(recalc.balance_idr, 600_000);

    const logs = listAuditLogs(db, { limit: 30 });
    assert.ok(logs.some((log) => log.action === "payment.record"));
    assert.ok(logs.some((log) => log.action === "payment.void"));
  } finally {
    db.close();
  }
});

test("Task 4 (U07/U08/U09): HTTP E2E WO -> Draft -> QC -> Final -> PDF/Print -> Partial Payments & technician 403", async () => {
  assert.ok(existsSync(distDir), "Expected built dist/");
  resetRateLimiter();
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "pw-phase3-e2e-"));
  const dbPath = path.join(tmpDir, "properworks.sqlite");
  const osContext = createOsContext({ dbPath, rootDir: distDir, seed: true });
  const handler = createRequestHandler(distDir, { osContext });
  const server = http.createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const ownerCookie = await loginCookie(baseUrl, "owner@properworks.local");
    const staffCookie = await loginCookie(baseUrl, "staff@properworks.local");
    const techCookie = await loginCookie(baseUrl, "tech@properworks.local");

    const hdrs = (cookie) => ({
      Cookie: cookie,
      "Content-Type": "application/json",
      "X-Requested-With": "ProperworksOS",
    });

    // Staff creates walk-in confirmed booking with customer + vehicle
    const bookingRes = await fetch(`${baseUrl}/api/os/bookings/walk-in`, {
      method: "POST",
      headers: hdrs(staffCookie),
      body: JSON.stringify({
        customer: {
          fullName: "E2E Pelanggan",
          phone: "0812-7700-8800",
          email: "e2e@example.test",
        },
        vehicle: {
          plateNumber: "AG 3333 EE",
          makeModel: "Toyota Fortuner",
          color: "Putih",
        },
        serviceName: "Nano Ceramic Coating",
        startDate: futureWibDate(2),
        startTime: "09:00",
        estimatedEndDate: futureWibDate(3),
        estimatedEndTime: "17:00",
        referralChannel: "sales_dealer",
      }),
    });
    assert.equal(bookingRes.status, 201);
    const { booking } = await bookingRes.json();

    // Check-in booking (idempotent)
    const checkInRes = await fetch(`${baseUrl}/api/os/work-orders/check-in`, {
      method: "POST",
      headers: hdrs(staffCookie),
      body: JSON.stringify({
        bookingId: booking.id,
        idempotencyKey: "e2e-chk-1",
      }),
    });
    assert.equal(checkInRes.status, 201);
    const checkedIn = await checkInRes.json();
    assert.equal(checkedIn.created, true);
    const woId = checkedIn.workOrder.id;
    const invId = checkedIn.draftInvoice.id;

    // Duplicate retry returns 200 created: false
    const retryRes = await fetch(`${baseUrl}/api/os/work-orders/check-in`, {
      method: "POST",
      headers: hdrs(staffCookie),
      body: JSON.stringify({
        bookingId: booking.id,
        idempotencyKey: "e2e-chk-1",
      }),
    });
    assert.equal(retryRes.status, 200);
    const retryBody = await retryRes.json();
    assert.equal(retryBody.created, false);
    assert.equal(retryBody.workOrder.id, woId);

    // Approve job
    const approveRes = await fetch(
      `${baseUrl}/api/os/work-orders/${encodeURIComponent(woId)}/approve`,
      {
        method: "POST",
        headers: hdrs(staffCookie),
        body: JSON.stringify({ approvedByName: "E2E Pelanggan" }),
      },
    );
    assert.equal(approveRes.status, 200);

    // Technician progresses to in_progress, passes QC, moves to ready
    assert.equal(
      (
        await fetch(
          `${baseUrl}/api/os/work-orders/${encodeURIComponent(woId)}/status`,
          {
            method: "POST",
            headers: hdrs(techCookie),
            body: JSON.stringify({ status: "in_progress" }),
          },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(
          `${baseUrl}/api/os/work-orders/${encodeURIComponent(woId)}/qc`,
          {
            method: "POST",
            headers: hdrs(techCookie),
            body: JSON.stringify({
              passed: true,
              checklist: SERVICE_WORKFLOWS.coating.stages.map((item) => ({
                item,
                passed: true,
              })),
            }),
          },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(
          `${baseUrl}/api/os/work-orders/${encodeURIComponent(woId)}/status`,
          {
            method: "POST",
            headers: hdrs(techCookie),
            body: JSON.stringify({ status: "ready" }),
          },
        )
      ).status,
      200,
    );

    // Technician RBAC blocks ALL financial endpoints (403)
    for (const finUrl of [
      "/api/os/invoices",
      `/api/os/invoices/${encodeURIComponent(invId)}`,
      `/api/os/invoices/${encodeURIComponent(invId)}/pdf`,
      `/api/os/invoices/${encodeURIComponent(invId)}/print`,
      "/api/os/payments",
    ]) {
      const denied = await fetch(`${baseUrl}${finUrl}`, {
        headers: { Cookie: techCookie },
      });
      assert.equal(denied.status, 403, `Expected 403 for tech on ${finUrl}`);
    }

    // Staff edits draft to Rp1.000.000 + external POS ref and finalizes
    const draftRes = await fetch(
      `${baseUrl}/api/os/invoices/${encodeURIComponent(invId)}/draft`,
      {
        method: "PUT",
        headers: hdrs(staffCookie),
        body: JSON.stringify({
          lines: [
            {
              description: "Nano Ceramic Coating",
              quantity: 1,
              unitPriceIdr: 1_200_000,
            },
          ],
          discountIdr: 200_000,
          taxIdr: 0,
          externalPosReference: "POS-E2E-001",
        }),
      },
    );
    assert.equal(draftRes.status, 200);

    const finRes = await fetch(
      `${baseUrl}/api/os/invoices/${encodeURIComponent(invId)}/finalize`,
      {
        method: "POST",
        headers: hdrs(staffCookie),
        body: JSON.stringify({}),
      },
    );
    assert.equal(finRes.status, 200);
    const finBody = await finRes.json();
    assert.match(finBody.invoice.invoice_number, /^INV-PW-\d{6}-0001$/u);

    // Download binary PDF
    const pdfRes = await fetch(
      `${baseUrl}/api/os/invoices/${encodeURIComponent(invId)}/pdf`,
      { headers: { Cookie: staffCookie } },
    );
    assert.equal(pdfRes.status, 200);
    assert.match(
      pdfRes.headers.get("content-type") || "",
      /^application\/pdf/iu,
    );
    assert.equal(pdfRes.headers.get("cache-control"), "no-store");
    assert.equal(pdfRes.headers.get("x-content-type-options"), "nosniff");
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBuf.toString("latin1").startsWith("%PDF-1.4"));
    assert.ok(pdfBuf.toString("latin1").trimEnd().endsWith("%%EOF"));

    // Printable HTML with CSP header
    const printRes = await fetch(
      `${baseUrl}/api/os/invoices/${encodeURIComponent(invId)}/print`,
      { headers: { Cookie: staffCookie } },
    );
    assert.equal(printRes.status, 200);
    assert.match(printRes.headers.get("content-type") || "", /^text\/html/iu);
    assert.match(
      printRes.headers.get("content-security-policy") || "",
      /default-src 'none'/iu,
    );

    // Partial payments Rp400.000 + Rp600.000
    const p1Res = await fetch(
      `${baseUrl}/api/os/invoices/${encodeURIComponent(invId)}/payments`,
      {
        method: "POST",
        headers: hdrs(staffCookie),
        body: JSON.stringify({
          amountIdr: 400_000,
          method: "cash",
          idempotencyKey: "e2e-pay-1",
        }),
      },
    );
    assert.equal(p1Res.status, 201);
    const p1Body = await p1Res.json();
    assert.equal(p1Body.invoice.balance_idr, 600_000);

    const p2Res = await fetch(
      `${baseUrl}/api/os/invoices/${encodeURIComponent(invId)}/payments`,
      {
        method: "POST",
        headers: hdrs(staffCookie),
        body: JSON.stringify({
          amountIdr: 600_000,
          method: "transfer",
          idempotencyKey: "e2e-pay-2",
        }),
      },
    );
    assert.equal(p2Res.status, 201);
    const p2Body = await p2Res.json();
    assert.equal(p2Body.invoice.balance_idr, 0);

    // Owner voids payment 2 -> balance returns to Rp600.000
    const voidPayRes = await fetch(
      `${baseUrl}/api/os/payments/${encodeURIComponent(p2Body.payment.id)}/void`,
      {
        method: "POST",
        headers: hdrs(ownerCookie),
        body: JSON.stringify({ reason: "Salah input mutasi" }),
      },
    );
    assert.equal(voidPayRes.status, 200);
    const voidPayBody = await voidPayRes.json();
    assert.equal(voidPayBody.invoice.balance_idr, 600_000);

    // Staff records vehicle handover
    const handoverRes = await fetch(
      `${baseUrl}/api/os/work-orders/${encodeURIComponent(woId)}/handover`,
      {
        method: "POST",
        headers: hdrs(staffCookie),
        body: JSON.stringify({ receiverName: "E2E Pelanggan" }),
      },
    );
    assert.equal(handoverRes.status, 200);
    const handoverBody = await handoverRes.json();
    assert.equal(handoverBody.workOrder.status, "handed_over");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    osContext.close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Final Review Fix #1: rework (qc -> in_progress and ready -> qc) resets qc_passed and blocks premature finalizeInvoice", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);
    const { booking } = seedConfirmedBooking(db, staff, "PW-WASH");
    const { workOrder, draftInvoice } = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-rework-1",
    });

    approveWorkOrderJob(db, staff, workOrder.id, { approvedByName: "Budi" });
    updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "in_progress",
    });
    recordWorkOrderQc(db, technician, workOrder.id, {
      passed: true,
      checklist: SERVICE_WORKFLOWS.wash.stages.map((item) => ({
        item,
        passed: true,
      })),
    });

    // Send back qc -> in_progress for rework
    const reworked = updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "in_progress",
    });
    assert.equal(reworked.qc_passed, false);
    assert.equal(reworked.qc_at, null);

    // Finalizing invoice while back in in_progress rework must fail
    assert.throws(
      () => finalizeInvoice(db, staff, draftInvoice.id),
      (err) => err.statusCode === 400 && err.code === "QC_REQUIRED",
    );

    // Re-pass QC -> move to ready -> send back ready -> qc resets qc_passed again
    recordWorkOrderQc(db, technician, workOrder.id, {
      passed: true,
      checklist: SERVICE_WORKFLOWS.wash.stages.map((item) => ({
        item,
        passed: true,
      })),
    });
    updateWorkOrderStatus(db, technician, workOrder.id, { status: "ready" });
    const backToQc = updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "qc",
    });
    assert.equal(backToQc.qc_passed, false);
    assert.equal(backToQc.qc_at, null);

    assert.throws(
      () =>
        updateWorkOrderStatus(db, technician, workOrder.id, {
          status: "ready",
        }),
      (err) => err.statusCode === 400 && err.code === "QC_REQUIRED",
    );
  } finally {
    db.close();
  }
});

test("Final Review Fix #2: cancelling WO rejects active final invoice and WorkOrdersPanel requires confirmation", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff, technician } = getSeededActors(db);
    const { booking } = seedConfirmedBooking(db, staff, "PW-COAT");
    const { workOrder, draftInvoice } = checkInWorkOrder(db, staff, {
      bookingId: booking.id,
      idempotencyKey: "chk-cancel-guard-1",
    });
    approveWorkOrderJob(db, staff, workOrder.id, { approvedByName: "Budi" });
    updateWorkOrderStatus(db, technician, workOrder.id, {
      status: "in_progress",
    });
    recordWorkOrderQc(db, technician, workOrder.id, {
      passed: true,
      checklist: SERVICE_WORKFLOWS.coating.stages.map((item) => ({
        item,
        passed: true,
      })),
    });
    finalizeInvoice(db, staff, draftInvoice.id);

    assert.throws(
      () =>
        updateWorkOrderStatus(db, staff, workOrder.id, { status: "cancelled" }),
      (err) =>
        err.statusCode === 409 && err.code === "WORK_ORDER_HAS_FINAL_INVOICE",
    );

    const woViewSrc = readFileSync(
      path.join(capsuleDir, "src/components/overview/WorkOrdersView.tsx"),
      "utf8",
    );
    assert.match(woViewSrc, /confirmCancelWo/u);
  } finally {
    db.close();
  }
});

test("Final Review Fix #3: isDraftInvoiceDirty detects unsaved edits and InvoicesView guards finalize", async () => {
  const apiClient = await import("../src/components/overview/api-client.ts");
  assert.equal(typeof apiClient.isDraftInvoiceDirty, "function");

  const saved = {
    lines: [
      { description: "Premium Wash", quantity: 1, unit_price_idr: 250_000 },
    ],
    discountIdr: 0,
    taxIdr: 0,
    externalPosReference: "POS-1",
  };
  assert.equal(
    apiClient.isDraftInvoiceDirty(saved, {
      lines: [
        { description: "Premium Wash", quantity: "1", unitPriceIdr: "250000" },
      ],
      discount: "0",
      tax: "0",
      externalPosReference: "POS-1",
    }),
    false,
  );
  assert.equal(
    apiClient.isDraftInvoiceDirty(saved, {
      lines: [
        { description: "Premium Wash", quantity: "1", unitPriceIdr: "300000" },
      ],
      discount: "0",
      tax: "0",
      externalPosReference: "POS-1",
    }),
    true,
  );
  assert.equal(
    apiClient.isDraftInvoiceDirty(saved, {
      lines: [
        { description: "Premium Wash", quantity: "1", unitPriceIdr: "250000" },
      ],
      discount: "50000",
      tax: "0",
      externalPosReference: "POS-1",
    }),
    true,
  );
  assert.equal(
    apiClient.isDraftInvoiceDirty(saved, {
      lines: [
        { description: "Premium Wash", quantity: "1", unitPriceIdr: "250000" },
      ],
      discount: "0",
      tax: "0",
      externalPosReference: "POS-2",
    }),
    true,
  );

  const invViewSrc = readFileSync(
    path.join(capsuleDir, "src/components/overview/InvoicesView.tsx"),
    "utf8",
  );
  assert.match(invViewSrc, /isDraftInvoiceDirty\(/u);
});

test("Final Review Fix #4: checkInWorkOrder rejects idempotencyKey reused across different booking or walk-in customer/vehicle", () => {
  const db = openDatabase({ dbPath: ":memory:", seed: true });
  try {
    const { staff } = getSeededActors(db);
    const {
      booking: b1,
      customer: c1,
      vehicle: v1,
    } = seedConfirmedBooking(db, staff, "PW-WASH");
    checkInWorkOrder(db, staff, {
      bookingId: b1.id,
      idempotencyKey: "shared-key-1",
    });

    // Second confirmed booking reusing shared-key-1 must throw 409 IDEMPOTENCY_CONFLICT
    const c2 = createCustomer(db, staff, {
      fullName: "Tono Pratama",
      phone: "0819-5555-6666",
    });
    const v2 = addVehicle(db, staff, c2.id, {
      plateNumber: "AG 8888 TP",
      makeModel: "Honda CR-V",
    });
    const g2 = createGuestBooking(db, {
      name: c2.full_name,
      phone: c2.phone_display,
      email: "tono@example.test",
      contactPreference: "whatsapp",
      serviceName: "Premium Wash",
      preferredDate: futureWibDate(3),
      preferredTime: "10:00",
      vehicleCount: 1,
      notes: "Honda CR-V",
    });
    const b2 = transitionBooking(db, staff, g2.id, {
      action: "confirm",
      expectedVersion: 1,
      customerId: c2.id,
      vehicleId: v2.id,
      confirmedDate: futureWibDate(3),
      confirmedTime: "10:00",
      estimatedEndDate: futureWibDate(3),
      estimatedEndTime: "12:00",
    });

    assert.throws(
      () =>
        checkInWorkOrder(db, staff, {
          bookingId: b2.id,
          idempotencyKey: "shared-key-1",
        }),
      (err) => err.statusCode === 409 && err.code === "IDEMPOTENCY_CONFLICT",
    );

    // Walk-in reusing shared-key-1 (originally bound to booking b1) must throw 409 IDEMPOTENCY_CONFLICT
    assert.throws(
      () =>
        checkInWorkOrder(db, staff, {
          customerId: c2.id,
          vehicleId: v2.id,
          serviceSummary: "Premium Wash",
          idempotencyKey: "shared-key-1",
        }),
      (err) => err.statusCode === 409 && err.code === "IDEMPOTENCY_CONFLICT",
    );

    // Walk-in key reused for a different customer/vehicle must also throw 409 IDEMPOTENCY_CONFLICT
    checkInWorkOrder(db, staff, {
      customerId: c1.id,
      vehicleId: v1.id,
      serviceSummary: "Detailing",
      idempotencyKey: "walkin-shared-key",
    });
    assert.throws(
      () =>
        checkInWorkOrder(db, staff, {
          customerId: c2.id,
          vehicleId: v2.id,
          serviceSummary: "Detailing",
          idempotencyKey: "walkin-shared-key",
        }),
      (err) => err.statusCode === 409 && err.code === "IDEMPOTENCY_CONFLICT",
    );
  } finally {
    db.close();
  }
});
