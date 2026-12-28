import { OsError } from "./errors.mjs";
import { escapeHtml } from "./pdf.mjs";
import { formatWibDateTime, nowIso } from "./time.mjs";
import { getWorkOrderById } from "./work-orders.mjs";

const PRINTABLE_STATUSES = new Set(["ready", "handed_over"]);

/** Care text lives in the knowledge base under this prefix plus the service code. */
export const CARE_ARTICLE_SLUG_PREFIX = "perawatan-";

function selectCareArticle(db, serviceId) {
  if (!serviceId) return null;
  const service = db
    .prepare("SELECT code FROM services WHERE id = ?")
    .get(serviceId);
  if (!service) return null;
  return (
    db
      .prepare(`
        SELECT title, content, version
        FROM knowledge_articles
        WHERE slug = ? AND verified_by_pic = 1 AND active = 1
      `)
      .get(`${CARE_ARTICLE_SLUG_PREFIX}${service.code.toLowerCase()}`) ?? null
  );
}

/**
 * One page for the customer. It never prints internal notes, the arrival
 * condition, prices, or warranty terms.
 */
export function renderServiceRecordHtml(db, actor, workOrderId) {
  const { workOrder, vehicle, customer } = getWorkOrderById(
    db,
    actor,
    workOrderId,
  );
  if (!PRINTABLE_STATUSES.has(workOrder.status)) {
    throw new OsError(
      409,
      "SERVICE_RECORD_NOT_READY",
      "Ringkasan servis tersedia setelah Work Order lulus QC dan berstatus Siap Ambil.",
    );
  }

  const checklist = JSON.parse(workOrder.qc_checklist_json);
  const checklistHtml = checklist.length
    ? `<ul>${checklist
        .map(
          (entry) =>
            `<li>${escapeHtml(entry.item)} — ${entry.passed ? "lulus" : "belum lulus"}</li>`,
        )
        .join("")}</ul>`
    : "";
  const care = selectCareArticle(db, workOrder.service_id);

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="text-scale" content="scale" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Ringkasan Servis ${escapeHtml(workOrder.wo_number)} — Properworks Autodetailing Kediri</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 1.5rem; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 0.9375rem; line-height: 1.5; color: #111; background: #f4f4f5; overflow-wrap: anywhere; }
    .sheet { max-width: 51.25rem; margin: 0 auto; background: #fff; padding: 2rem; border: 1px solid #e4e4e7; border-radius: 6px; }
    .header { border-bottom: 2px solid #18181b; padding-bottom: 1rem; }
    h1 { margin: 0; font-size: clamp(1.125rem, 1rem + 0.5vw, 1.375rem); line-height: 1.25; text-wrap: balance; }
    h2 { margin: 1.625rem 0 0.5rem; font-size: 1rem; line-height: 1.35; text-wrap: balance; }
    p { margin: 0; }
    ul { margin: 0.5rem 0 0; padding-left: 1.25rem; }
    .muted { color: #52525b; font-size: 0.875rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(13.75rem, 1fr)); gap: 1rem; margin-top: 1.25rem; }
    .care { white-space: pre-line; }
    @media (max-width: 30rem) {
      body { padding: 0.75rem; }
      .sheet { padding: 1.25rem; }
    }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { border: none; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="header">
      <h1>Ringkasan Servis</h1>
      <p class="muted">Properworks Autodetailing Kediri · ${escapeHtml(workOrder.wo_number)}</p>
    </header>

    <section class="grid">
      ${
        customer
          ? `<div>
        <p class="muted">Pelanggan</p>
        <p><strong>${escapeHtml(customer.full_name)}</strong></p>
      </div>`
          : ""
      }
      <div>
        <p class="muted">Kendaraan</p>
        <p><strong>${escapeHtml(vehicle.plate_number)}</strong> — ${escapeHtml(vehicle.make_model)}</p>
      </div>
      <div>
        <p class="muted">Mobil masuk</p>
        <p>${escapeHtml(formatWibDateTime(workOrder.checked_in_at))}</p>
      </div>
      ${
        workOrder.handed_over_at
          ? `<div>
        <p class="muted">Diserahkan</p>
        <p>${escapeHtml(formatWibDateTime(workOrder.handed_over_at))} kepada ${escapeHtml(workOrder.handover_receiver_name)}</p>
      </div>`
          : ""
      }
    </section>

    <h2>Pekerjaan</h2>
    <p>${escapeHtml(workOrder.service_summary)}</p>

    <h2>Pemeriksaan kualitas</h2>
    <p>Lulus pemeriksaan${workOrder.qc_at ? ` pada ${escapeHtml(formatWibDateTime(workOrder.qc_at))}` : ""}.</p>
    ${checklistHtml}

    <h2>${escapeHtml(care ? care.title : "Panduan perawatan")}</h2>
    ${
      care
        ? `<p class="care">${escapeHtml(care.content)}</p>
    <p class="muted">Versi panduan: ${escapeHtml(care.version)}</p>`
        : "<p>Panduan perawatan untuk layanan ini belum disetujui.</p>"
    }

    <p class="muted" style="margin-top:1.75rem;">Dicetak ${escapeHtml(formatWibDateTime(nowIso()))}</p>
  </article>
</body>
</html>`;
}
