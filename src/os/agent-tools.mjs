import { getStaffCalendar } from "./bookings.mjs";
import { getDashboardSummary } from "./dashboard.mjs";
import { OsError } from "./errors.mjs";
import { searchKnowledge } from "./knowledge.mjs";
import { CLIENT_DATA_GAPS } from "./operations-profile.mjs";
import { formatIdrPlain } from "./pdf.mjs";
import { hasPermission, requirePermission } from "./rbac.mjs";
import { nowIso, toWibDateString } from "./time.mjs";

export const AGENT_TOOL_ALLOWLIST = Object.freeze([
  "get_daily_briefing",
  "get_calendar_and_booking_draft",
  "get_followup_candidates_and_wa_draft",
  "get_workshop_status",
  "get_outstanding_invoices",
  "search_official_knowledge",
]);

const ALLOWLIST_SET = new Set(AGENT_TOOL_ALLOWLIST);

export const DRAFT_DISCLAIMER =
  "Draft AI — belum disimpan, dikonfirmasi, atau dikirim. Staf wajib verifikasi dan eksekusi manual.";

const CLIENT_DATA_GAP_MATCHERS = Object.freeze([
  {
    id: "p0-business-identity",
    pattern:
      /\b(alamat\s+(lengkap|jalan|workshop)|nama\s+(legal|usaha\s+resmi)|jam\s+operasional|nomor\s+whatsapp\s+(bisnis|resmi)|wa\s+resmi)\b/iu,
  },
  {
    id: "p0-pricing-duration",
    pattern:
      /\b(daftar\s+harga|harga\s+resmi|tarif\s+resmi|durasi\s+standar|pricelist|price\s+list)\b/iu,
  },
  {
    id: "p0-product-warranty",
    pattern:
      /\b(crystal\s*shield|nippon|syarat\s+(&|dan)?\s*(ketentuan\s+)?garansi|ketentuan\s+garansi|klaim\s+garansi|garansi\s+\d+\s+tahun|ejaan\s+merek)\b/iu,
  },
  {
    id: "p0-marketing-spend-period",
    pattern: /\b(periode\s+(biaya|iklan|pemasaran)|650\.?000|rp\s*650)\b/iu,
  },
  {
    id: "p0-pos-system",
    pattern:
      /\b(nama\s+aplikasi\s+pos|aplikasi\s+pos\s+eksisting|sistem\s+pos\s+eksisting|pakai\s+pos\s+apa|ganti\s+pos)\b/iu,
  },
  {
    id: "p1-social-insights",
    pattern: /\b(insight\s+(ig|fb|instagram|facebook|tiktok)|90\s+hari)\b/iu,
  },
  {
    id: "p1-wa-leads",
    pattern: /\b(data\s+lead|response\s+time\s+wa|alasan\s+tidak\s+beli)\b/iu,
  },
  {
    id: "p1-visit-history",
    pattern: /\b(histori\s+kunjungan\s+lama|riwayat\s+kunjungan\s+sebelum)\b/iu,
  },
  {
    id: "p1-competitor-prices",
    pattern: /\b(harga\s+kompetitor|banding\s+kompetitor)\b/iu,
  },
  {
    id: "p1-payment-steps",
    pattern: /\b(langkah\s+pembayaran\s+aktual)\b/iu,
  },
  {
    id: "p2-staff-authority",
    pattern: /\b(kewenangan\s+(tiap\s+)?staf|batas\s+persetujuan\s+staf)\b/iu,
  },
  {
    id: "p2-invoice-format",
    pattern: /\b(format\s+invoice\s+resmi)\b/iu,
  },
  {
    id: "p2-extra-work-complaints",
    pattern: /\b(penanganan\s+komplain|persetujuan\s+kerja\s+tambahan)\b/iu,
  },
  {
    id: "p2-consent-retention-access",
    pattern: /\b(masa\s+simpan|retensi\s+data|kebijakan\s+consent\s+resmi)\b/iu,
  },
  {
    id: "p2-infra-integrations",
    pattern:
      /\b(payment\s+gateway|whatsapp\s+api\s+resmi|keputusan\s+hosting)\b/iu,
  },
  {
    id: "p2-pilot-training-uat",
    pattern:
      /\b(kriteria\s+pilot|jadwal\s+pelatihan|penanggung\s+jawab\s+uat)\b/iu,
  },
]);

function addDaysYmd(baseYmd, days) {
  const ms = Date.parse(`${baseYmd}T12:00:00+07:00`);
  if (Number.isNaN(ms)) return toWibDateString(nowIso());
  return toWibDateString(new Date(ms + days * 86_400_000).toISOString());
}

export function matchClientDataGaps(query) {
  if (typeof query !== "string" || !query.trim()) return [];
  const hits = new Set();
  for (const matcher of CLIENT_DATA_GAP_MATCHERS) {
    if (matcher.pattern.test(query)) {
      hits.add(matcher.id);
    }
  }
  if (hits.size === 0) return [];
  return CLIENT_DATA_GAPS.filter((gap) => hits.has(gap.id)).map((gap) => ({
    id: gap.id,
    priority: gap.priority,
    topic: gap.topic,
    status: gap.status,
  }));
}

function runDailyBriefing(db, actor, params) {
  requirePermission(actor, "dashboard:read");
  const summary = getDashboardSummary(db, actor, { now: params.now });
  const citations = [];

  for (const item of summary.bookings.pendingItems.slice(0, 3)) {
    citations.push({
      kind: "booking",
      id: item.id,
      label: `${item.reference_code} — ${item.service_name}`,
      routeSection: "bookings",
    });
  }
  for (const wo of summary.workOrders.overdueItems.slice(0, 3)) {
    citations.push({
      kind: "work_order",
      id: wo.id,
      label: `${wo.wo_number} (terlambat)`,
      routeSection: "work-orders",
    });
  }
  for (const wo of summary.workOrders.readyItems.slice(0, 3)) {
    citations.push({
      kind: "work_order",
      id: wo.id,
      label: `${wo.wo_number} (siap serah terima)`,
      routeSection: "work-orders",
    });
  }
  if (summary.finance) {
    for (const inv of summary.finance.unpaidInvoices.slice(0, 3)) {
      citations.push({
        kind: "invoice",
        id: inv.id,
        label: inv.invoice_number || inv.wo_number,
        routeSection: "invoices",
      });
    }
  }

  return {
    tool: "get_daily_briefing",
    data: summary,
    citations,
    drafts: [],
  };
}

function inferServiceFromText(text) {
  const lower = String(text || "").toLowerCase();
  if (lower.includes("ppf") || lower.includes("film")) {
    return "Paint Protection Film (PPF)";
  }
  if (lower.includes("coating") || lower.includes("ceramic")) {
    return "Nano Ceramic Coating";
  }
  if (lower.includes("detailing") || lower.includes("polish")) {
    return "Detailing";
  }
  if (lower.includes("wash") || lower.includes("cuci")) {
    return "Premium Wash";
  }
  return "";
}

function runCalendarAndBookingDraft(db, actor, params) {
  requirePermission(actor, "bookings:read");
  const todayYmd = toWibDateString(params.now || nowIso());
  const fromDate =
    typeof params.fromDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/u.test(params.fromDate)
      ? params.fromDate
      : todayYmd;
  const toDate =
    typeof params.toDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/u.test(params.toDate)
      ? params.toDate
      : addDaysYmd(fromDate, 3);

  const calendar = getStaffCalendar(db, actor, { fromDate, toDate });
  const citations = calendar.items.slice(0, 6).map((item) => ({
    kind: "booking",
    id: item.id,
    label: `${item.reference_code} — ${item.service_name} (${item.status})`,
    routeSection: "bookings",
  }));

  const drafts = [];
  if (hasPermission(actor.role, "bookings:write")) {
    const requestedService =
      (typeof params.serviceName === "string" && params.serviceName.trim()) ||
      inferServiceFromText(params.notes) ||
      "Premium Wash";
    const tomorrowYmd = addDaysYmd(todayYmd, 1);
    const preferredDate =
      typeof params.preferredDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/u.test(params.preferredDate)
        ? params.preferredDate
        : tomorrowYmd;
    const isMultiDay = /coating|ppf/iu.test(requestedService);
    const estimatedEndDate = isMultiDay
      ? addDaysYmd(preferredDate, 1)
      : preferredDate;
    drafts.push({
      type: "booking_prefill",
      title: `Draft Permintaan Booking: ${requestedService}`,
      disclaimer: DRAFT_DISCLAIMER,
      payload: {
        serviceName: requestedService,
        startDate: preferredDate,
        startTime: "10:00",
        estimatedEndDate,
        estimatedEndTime: isMultiDay ? "16:00" : "13:00",
        referralChannel: "whatsapp",
        staffNotes:
          typeof params.notes === "string" && params.notes.trim()
            ? `Draft dari AI Agent (cek manual jadwal): ${params.notes.trim().slice(0, 240)}`
            : "Draft dari AI Agent — wajib cek kalender dan konfirmasi manual sebelum disimpan.",
      },
    });
  }

  return {
    tool: "get_calendar_and_booking_draft",
    data: {
      fromDate: calendar.fromDate,
      toDate: calendar.toDate,
      itemCount: calendar.items.length,
      items: calendar.items.slice(0, 10),
    },
    citations,
    drafts,
  };
}

function runFollowupCandidatesAndWaDraft(db, actor) {
  requirePermission(actor, "customers:read");

  const optOutRow = db
    .prepare(`
      SELECT COUNT(*) AS n
      FROM customers c
      WHERE c.promo_opt_out = 1
        AND EXISTS (
          SELECT 1 FROM work_orders w
          WHERE w.customer_id = c.id
            AND w.status IN ('ready', 'handed_over')
        )
    `)
    .get();
  const excludedOptOutCount = Number(optOutRow?.n ?? 0);

  const rows = db
    .prepare(`
      SELECT
        c.id,
        c.full_name,
        c.phone_display,
        c.phone_normalized,
        c.promo_consent,
        c.promo_opt_out,
        (
          SELECT MAX(COALESCE(w.handed_over_at, w.qc_at, w.updated_at))
          FROM work_orders w
          WHERE w.customer_id = c.id
            AND w.status IN ('ready', 'handed_over')
        ) AS last_service_at,
        (
          SELECT w.service_summary
          FROM work_orders w
          WHERE w.customer_id = c.id
            AND w.status IN ('ready', 'handed_over')
          ORDER BY COALESCE(w.handed_over_at, w.qc_at, w.updated_at) DESC
          LIMIT 1
        ) AS last_service_summary,
        (
          SELECT COUNT(*)
          FROM work_orders w
          WHERE w.customer_id = c.id
            AND w.status IN ('ready', 'handed_over')
        ) AS completed_wo_count
      FROM customers c
      WHERE c.promo_opt_out = 0
        AND EXISTS (
          SELECT 1 FROM work_orders w
          WHERE w.customer_id = c.id
            AND w.status IN ('ready', 'handed_over')
        )
      ORDER BY last_service_at ASC, c.updated_at ASC
      LIMIT 5
    `)
    .all();

  const candidates = [];
  const citations = [];
  const drafts = [];

  for (const row of rows) {
    candidates.push({
      customerId: row.id,
      fullName: row.full_name,
      lastServiceAt: row.last_service_at ?? null,
      lastServiceSummary: row.last_service_summary || "Perawatan workshop",
      completedWoCount: Number(row.completed_wo_count ?? 0),
      promoConsent: row.promo_consent === 1,
    });
    citations.push({
      kind: "customer",
      id: row.id,
      label: row.full_name,
      routeSection: "customers",
    });

    const serviceLabel = row.last_service_summary || "perawatan kendaraan";
    const message = `Halo Kak ${row.full_name}, salam dari Properworks Autodetailing. Bagaimana kondisi hasil ${serviceLabel} kendaraan Kakak sejauh ini? Bila perlu pengecekan atau jadwal perawatan berikutnya (wajib booking), silakan balas pesan ini. Terima kasih.`;
    drafts.push({
      type: "whatsapp_message",
      title: `Draft WA Follow-up: ${row.full_name}`,
      disclaimer: DRAFT_DISCLAIMER,
      payload: {
        customerId: row.id,
        customerName: row.full_name,
        phoneDisplay: row.phone_display,
        whatsappUrl: `https://wa.me/${row.phone_normalized}?text=${encodeURIComponent(message)}`,
        message,
      },
    });
  }

  return {
    tool: "get_followup_candidates_and_wa_draft",
    data: {
      eligibleCount: candidates.length,
      excludedOptOutCount,
      candidates,
    },
    citations,
    drafts,
  };
}

function runWorkshopStatus(db, actor, params) {
  requirePermission(actor, "work_orders:read");
  const summary = getDashboardSummary(db, actor, { now: params.now });
  const citations = [];
  for (const wo of summary.workOrders.overdueItems.slice(0, 5)) {
    citations.push({
      kind: "work_order",
      id: wo.id,
      label: `${wo.wo_number} (terlambat)`,
      routeSection: "work-orders",
    });
  }
  for (const wo of summary.workOrders.readyItems.slice(0, 5)) {
    citations.push({
      kind: "work_order",
      id: wo.id,
      label: `${wo.wo_number} (siap serah terima)`,
      routeSection: "work-orders",
    });
  }

  return {
    tool: "get_workshop_status",
    data: summary.workOrders,
    citations,
    drafts: [],
  };
}

function runOutstandingInvoices(db, actor) {
  requirePermission(actor, "invoices:read");

  const totals = db
    .prepare(`
      SELECT
        COUNT(*) AS unpaid_count,
        COALESCE(SUM(balance_idr), 0) AS total_outstanding
      FROM invoices
      WHERE status = 'final' AND balance_idr > 0
    `)
    .get();

  const rows = db
    .prepare(`
      SELECT
        i.id,
        i.invoice_number,
        i.work_order_id,
        i.total_idr,
        i.paid_idr,
        i.balance_idr,
        i.issued_at,
        i.external_pos_reference,
        w.wo_number,
        c.full_name AS customer_name,
        v.plate_number
      FROM invoices i
      JOIN work_orders w ON w.id = i.work_order_id
      JOIN customers c ON c.id = w.customer_id
      JOIN vehicles v ON v.id = w.vehicle_id
      WHERE i.status = 'final' AND i.balance_idr > 0
      ORDER BY i.issued_at ASC, i.created_at ASC
      LIMIT 25
    `)
    .all();

  const invoices = rows.map((row) => ({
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
    external_pos_reference: row.external_pos_reference || "",
  }));

  const citations = invoices.slice(0, 8).map((inv) => ({
    kind: "invoice",
    id: inv.id,
    label: `${inv.invoice_number || inv.wo_number} (sisa ${formatIdrPlain(inv.balance_idr)})`,
    routeSection: "invoices",
  }));

  return {
    tool: "get_outstanding_invoices",
    data: {
      unpaidCount: Number(totals?.unpaid_count ?? 0),
      totalOutstandingIdr: Number(totals?.total_outstanding ?? 0),
      invoices,
    },
    citations,
    drafts: [],
  };
}

function runSearchOfficialKnowledge(db, actor, params) {
  requirePermission(actor, "knowledge:read");
  const query = typeof params.query === "string" ? params.query.trim() : "";

  const matchedDataGaps = matchClientDataGaps(query);
  const searchedArticles = searchKnowledge(db, actor, query);
  const articles =
    matchedDataGaps.length > 0
      ? searchedArticles.filter((article) => article.verified_by_pic === true)
      : searchedArticles;

  if (articles.length === 0) {
    if (matchedDataGaps.length > 0) {
      return {
        tool: "search_official_knowledge",
        data: {
          found: false,
          query,
          matchedDataGaps,
          articles: [],
          refusalNotice:
            "Informasi ini berstatus BELUM_ADA / menunggu verifikasi resmi PIC pada G2. Jangan mengarang harga, merek, syarat garansi, atau kebijakan — silakan konfirmasi langsung ke PIC Properworks.",
        },
        citations: [],
        drafts: [],
      };
    }
    return {
      tool: "search_official_knowledge",
      data: {
        found: false,
        query,
        matchedDataGaps: [],
        articles: [],
        refusalNotice:
          "Data tersebut tidak tersedia di Knowledge Base resmi Properworks saat ini. Silakan konfirmasi ke PIC sebelum menyampaikan jawaban ke pelanggan.",
      },
      citations: [],
      drafts: [],
    };
  }

  const citations = articles.slice(0, 5).map((article) => ({
    kind: "knowledge",
    id: article.id,
    label: `${article.title} (v${article.version})`,
    routeSection: "knowledge",
  }));

  return {
    tool: "search_official_knowledge",
    data: {
      found: true,
      query,
      matchedDataGaps: [],
      articles: articles.slice(0, 5).map((article) => ({
        id: article.id,
        slug: article.slug,
        category: article.category,
        title: article.title,
        content: article.content,
        version: article.version,
        verified_by_pic: article.verified_by_pic,
        updated_at: article.updated_at,
      })),
    },
    citations,
    drafts: [],
  };
}

export function executeAgentTool(db, actor, toolName, params = {}) {
  if (typeof toolName !== "string" || !ALLOWLIST_SET.has(toolName)) {
    throw new OsError(
      403,
      "TOOL_NOT_ALLOWED",
      "Tool yang diminta tidak termasuk daftar baca resmi AI Agent.",
    );
  }

  const safeParams =
    params && typeof params === "object" && !Array.isArray(params)
      ? params
      : {};

  switch (toolName) {
    case "get_daily_briefing":
      return runDailyBriefing(db, actor, safeParams);
    case "get_calendar_and_booking_draft":
      return runCalendarAndBookingDraft(db, actor, safeParams);
    case "get_followup_candidates_and_wa_draft":
      return runFollowupCandidatesAndWaDraft(db, actor);
    case "get_workshop_status":
      return runWorkshopStatus(db, actor, safeParams);
    case "get_outstanding_invoices":
      return runOutstandingInvoices(db, actor);
    case "search_official_knowledge":
      return runSearchOfficialKnowledge(db, actor, safeParams);
    default:
      throw new OsError(
        403,
        "TOOL_NOT_ALLOWED",
        "Tool yang diminta tidak diizinkan.",
      );
  }
}
