import { hasPermission, requirePermission } from "./rbac.mjs";
import { nowIso, parseWibLocalToIso, toWibDateString } from "./time.mjs";

const ACTIVE_WO_STATUSES = Object.freeze([
  "checked_in",
  "in_progress",
  "qc",
  "ready",
]);

function getWibDayBoundsIso(referenceIso) {
  const dayYmd = toWibDateString(referenceIso);
  const startIso = parseWibLocalToIso(dayYmd, "00:00");
  const endIso = new Date(
    Date.parse(parseWibLocalToIso(dayYmd, "23:59")) + 59_999,
  ).toISOString();
  return { dayYmd, startIso, endIso };
}

export function getDashboardSummary(db, actor, options = {}) {
  requirePermission(actor, "dashboard:read");

  const referenceIso =
    typeof options.now === "string" && !Number.isNaN(Date.parse(options.now))
      ? new Date(options.now).toISOString()
      : nowIso();
  const referenceMs = Date.parse(referenceIso);
  const { startIso: dayStartIso, endIso: dayEndIso } =
    getWibDayBoundsIso(referenceIso);

  const canReadFinance = hasPermission(actor.role, "invoices:read");
  const canReadCustomerPii = hasPermission(actor.role, "customers:read");

  const pendingRow = db
    .prepare("SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending'")
    .get();
  const pendingCount = Number(pendingRow?.n ?? 0);

  const todayRow = db
    .prepare(`
      SELECT COUNT(*) AS n
      FROM bookings
      WHERE status NOT IN ('declined', 'cancelled')
        AND COALESCE(confirmed_start_at, preferred_start_at) >= ?
        AND COALESCE(confirmed_start_at, preferred_start_at) <= ?
    `)
    .get(dayStartIso, dayEndIso);
  const todayCount = Number(todayRow?.n ?? 0);

  const pendingRows = db
    .prepare(`
      SELECT
        b.id,
        b.reference_code,
        b.status,
        b.service_name,
        b.preferred_start_at,
        b.confirmed_start_at,
        b.guest_name,
        c.full_name AS customer_name,
        v.plate_number,
        v.make_model
      FROM bookings b
      LEFT JOIN customers c ON c.id = b.customer_id
      LEFT JOIN vehicles v ON v.id = b.vehicle_id
      WHERE b.status = 'pending'
      ORDER BY b.preferred_start_at ASC, b.created_at ASC
      LIMIT 10
    `)
    .all();

  const pendingItems = pendingRows.map((row) => ({
    id: row.id,
    reference_code: row.reference_code,
    status: row.status,
    service_name: row.service_name,
    preferred_start_at: row.preferred_start_at,
    confirmed_start_at: row.confirmed_start_at ?? null,
    plate_number: row.plate_number ?? null,
    make_model: row.make_model ?? null,
    ...(canReadCustomerPii
      ? { display_name: row.customer_name || row.guest_name || null }
      : {}),
  }));

  const woPlaceholders = ACTIVE_WO_STATUSES.map(() => "?").join(", ");
  const activeWoRows = db
    .prepare(`
      SELECT
        w.id,
        w.wo_number,
        w.status,
        w.service_summary,
        w.estimated_end_at,
        w.qc_passed,
        v.plate_number,
        v.make_model,
        c.full_name AS customer_name,
        b.pickup_requested,
        b.delivery_requested
      FROM work_orders w
      LEFT JOIN vehicles v ON v.id = w.vehicle_id
      LEFT JOIN customers c ON c.id = w.customer_id
      LEFT JOIN bookings b ON b.id = w.booking_id
      WHERE w.status IN (${woPlaceholders})
      ORDER BY
        CASE WHEN w.estimated_end_at IS NULL THEN 1 ELSE 0 END ASC,
        w.estimated_end_at ASC,
        w.created_at ASC
    `)
    .all(...ACTIVE_WO_STATUSES);

  const mapWoRef = (row) => ({
    id: row.id,
    wo_number: row.wo_number,
    status: row.status,
    service_summary: row.service_summary,
    estimated_end_at: row.estimated_end_at ?? null,
    qc_passed: row.qc_passed === 1,
    plate_number: row.plate_number ?? null,
    make_model: row.make_model ?? null,
    pickup_requested: row.pickup_requested === 1,
    delivery_requested: row.delivery_requested === 1,
    ...(canReadCustomerPii ? { customer_name: row.customer_name ?? null } : {}),
  });

  const overdueRows = activeWoRows.filter((row) => {
    if (!row.estimated_end_at || row.status === "ready") return false;
    const estMs = Date.parse(row.estimated_end_at);
    return Number.isFinite(estMs) && estMs < referenceMs;
  });
  const readyRows = activeWoRows.filter((row) => row.status === "ready");

  let finance = null;
  if (canReadFinance) {
    const unpaidTotals = db
      .prepare(`
        SELECT
          COUNT(*) AS unpaid_count,
          COALESCE(SUM(balance_idr), 0) AS total_outstanding
        FROM invoices
        WHERE status = 'final' AND balance_idr > 0
      `)
      .get();

    const unpaidRows = db
      .prepare(`
        SELECT
          i.id,
          i.invoice_number,
          i.work_order_id,
          i.total_idr,
          i.paid_idr,
          i.balance_idr,
          i.issued_at,
          w.wo_number,
          c.full_name AS customer_name,
          v.plate_number
        FROM invoices i
        JOIN work_orders w ON w.id = i.work_order_id
        JOIN customers c ON c.id = w.customer_id
        JOIN vehicles v ON v.id = w.vehicle_id
        WHERE i.status = 'final' AND i.balance_idr > 0
        ORDER BY i.issued_at ASC, i.created_at ASC
        LIMIT 10
      `)
      .all();

    const paymentsTodayRow = db
      .prepare(`
        SELECT COALESCE(SUM(amount_idr), 0) AS total_paid_today
        FROM payments
        WHERE status = 'valid'
          AND paid_at >= ?
          AND paid_at <= ?
      `)
      .get(dayStartIso, dayEndIso);

    finance = {
      unpaidFinalCount: Number(unpaidTotals?.unpaid_count ?? 0),
      totalOutstandingIdr: Number(unpaidTotals?.total_outstanding ?? 0),
      paymentsTodayIdr: Number(paymentsTodayRow?.total_paid_today ?? 0),
      unpaidInvoices: unpaidRows.map((row) => ({
        id: row.id,
        invoice_number: row.invoice_number,
        work_order_id: row.work_order_id,
        wo_number: row.wo_number,
        customer_name: row.customer_name,
        plate_number: row.plate_number,
        total_idr: Number(row.total_idr),
        paid_idr: Number(row.paid_idr),
        balance_idr: Number(row.balance_idr),
        issued_at: row.issued_at ?? null,
      })),
    };
  }

  return {
    generatedAtWib: referenceIso,
    bookings: {
      pendingCount,
      todayCount,
      pendingItems,
    },
    workOrders: {
      activeCount: activeWoRows.length,
      overdueCount: overdueRows.length,
      readyCount: readyRows.length,
      overdueItems: overdueRows.slice(0, 10).map(mapWoRef),
      readyItems: readyRows.slice(0, 10).map(mapWoRef),
    },
    finance,
  };
}
