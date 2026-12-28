import { formatWibDateTime } from "./time.mjs";

export function formatIdrPlain(amount) {
  const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const grouped = String(abs).replace(/\B(?=(\d{3})+(?!\d))/gu, ".");
  return `${sign}Rp${grouped}`;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeAsciiText(value) {
  return String(value ?? "")
    .replaceAll("\u2014", "-")
    .replaceAll("\u2013", "-")
    .replaceAll("\u2018", "'")
    .replaceAll("\u2019", "'")
    .replaceAll("\u201C", '"')
    .replaceAll("\u201D", '"')
    .replaceAll("\u2026", "...")
    .replaceAll("\u00A0", " ")
    .replace(/[\r\n\t]+/gu, " ")
    .replace(/[^\x20-\xFF]/gu, "?")
    .trim();
}

function escapePdfString(value) {
  return normalizeAsciiText(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function wrapText(value, maxChars) {
  const normalized = normalizeAsciiText(value);
  if (!normalized) return [""];
  if (normalized.length <= maxChars) return [normalized];

  const words = normalized.split(/\s+/u);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
      continue;
    }
    if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        current = "";
        for (let i = 0; i < word.length; i += maxChars) {
          const slice = word.slice(i, i + maxChars);
          if (i + maxChars >= word.length) {
            current = slice;
          } else {
            lines.push(slice);
          }
        }
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function resolveStatusBanner(status) {
  if (status === "void") {
    return "VOID - INVOICE DIBATALKAN";
  }
  if (status !== "final") {
    return "DRAFT - BUKAN INVOICE FINAL";
  }
  return null;
}

function drawText(commands, { font = "F1", size = 10, x, y, text, color }) {
  if (color) {
    commands.push(`${color[0]} ${color[1]} ${color[2]} rg`);
  } else {
    commands.push("0 0 0 rg");
  }
  commands.push(
    `BT /${font} ${size} Tf ${x} ${y} Td (${escapePdfString(text)}) Tj ET`,
  );
}

function drawLine(commands, x1, y1, x2, y2, width = 0.5, gray = 0.75) {
  commands.push(`${gray} G ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
}

function drawRect(commands, x, y, w, h, fillGray = 0.94) {
  commands.push(`${fillGray} g ${x} ${y} ${w} ${h} re f`);
}

export function renderInvoicePdfBuffer(invoiceDetail) {
  const { invoice, lines = [], workOrder, customer, vehicle } = invoiceDetail;
  const statusBanner = resolveStatusBanner(invoice.status);
  const commands = [];

  const left = 42;
  const right = 553;
  const contentWidth = right - left;
  let y = 795;

  // Header
  drawText(commands, {
    font: "F2",
    size: 16,
    x: left,
    y,
    text: "Properworks Autodetailing Kediri",
  });
  drawText(commands, {
    font: "F2",
    size: 13,
    x: 410,
    y,
    text:
      invoice.status === "final"
        ? "INVOICE FINAL"
        : invoice.status === "void"
          ? "INVOICE VOID"
          : "DRAFT INVOICE",
    color: invoice.status === "void" ? [0.7, 0.1, 0.1] : [0.1, 0.1, 0.1],
  });
  y -= 16;

  drawText(commands, {
    font: "F1",
    size: 9,
    x: left,
    y,
    text: "Kediri, Jawa Timur (Alamat resmi & nomor WA bisnis menunggu G2)",
    color: [0.35, 0.35, 0.35],
  });
  const refLabel = invoice.invoice_number || "DRAFT (Belum Bernomor)";
  drawText(commands, {
    font: "F2",
    size: 10,
    x: 410,
    y,
    text: refLabel,
  });
  y -= 14;

  const dateIso = invoice.issued_at || invoice.updated_at || invoice.created_at;
  const dateLabel = dateIso ? formatWibDateTime(dateIso) : "-";
  drawText(commands, {
    font: "F1",
    size: 9,
    x: 410,
    y,
    text: `Tanggal: ${dateLabel}`,
    color: [0.3, 0.3, 0.3],
  });
  y -= 8;

  if (statusBanner) {
    y -= 18;
    drawRect(
      commands,
      left,
      y - 4,
      contentWidth,
      20,
      invoice.status === "void" ? 0.92 : 0.95,
    );
    drawText(commands, {
      font: "F2",
      size: 10,
      x: left + 10,
      y: y + 2,
      text: statusBanner,
      color: invoice.status === "void" ? [0.65, 0.08, 0.08] : [0.45, 0.3, 0],
    });
    y -= 12;
  }

  drawLine(commands, left, y, right, y, 0.8, 0.2);
  y -= 18;

  // Customer & Vehicle block
  drawText(commands, { font: "F2", size: 9, x: left, y, text: "PELANGGAN" });
  drawText(commands, {
    font: "F2",
    size: 9,
    x: 300,
    y,
    text: "KENDARAAN & WORK ORDER",
  });
  y -= 13;

  const customerName = customer?.full_name || "-";
  const customerPhone = customer?.phone_display || "-";
  const vehicleDesc = vehicle
    ? `${vehicle.plate_number || "-"} - ${vehicle.make_model || "-"}${vehicle.color ? ` (${vehicle.color})` : ""}`
    : "-";
  const woLabel = workOrder?.wo_number || "-";

  drawText(commands, {
    font: "F1",
    size: 9.5,
    x: left,
    y,
    text: customerName.slice(0, 48),
  });
  drawText(commands, {
    font: "F1",
    size: 9.5,
    x: 300,
    y,
    text: vehicleDesc.slice(0, 48),
  });
  y -= 13;

  drawText(commands, {
    font: "F1",
    size: 9,
    x: left,
    y,
    text: `Telp/WA: ${customerPhone}`,
    color: [0.3, 0.3, 0.3],
  });
  drawText(commands, {
    font: "F1",
    size: 9,
    x: 300,
    y,
    text: `WO: ${woLabel}`,
    color: [0.3, 0.3, 0.3],
  });
  y -= 13;

  if (invoice.external_pos_reference) {
    drawText(commands, {
      font: "F1",
      size: 9,
      x: 300,
      y,
      text: `Ref POS: ${invoice.external_pos_reference}`,
      color: [0.25, 0.25, 0.25],
    });
    y -= 13;
  }

  if (invoice.void_reason) {
    drawText(commands, {
      font: "F1",
      size: 8.5,
      x: left,
      y,
      text: `Alasan Void: ${invoice.void_reason}`,
      color: [0.65, 0.08, 0.08],
    });
    y -= 13;
  }

  y -= 8;

  // Table header
  drawRect(commands, left, y - 5, contentWidth, 18, 0.92);
  drawText(commands, {
    font: "F2",
    size: 9,
    x: left + 6,
    y,
    text: "Deskripsi Layanan / Item",
  });
  drawText(commands, { font: "F2", size: 9, x: 330, y, text: "Qty" });
  drawText(commands, { font: "F2", size: 9, x: 375, y, text: "Harga Satuan" });
  drawText(commands, { font: "F2", size: 9, x: 470, y, text: "Jumlah" });
  y -= 20;

  const minTableY = 230;
  let truncated = false;
  for (const line of lines) {
    const wrapped = wrapText(line.description, 46);
    if (y - wrapped.length * 12 < minTableY) {
      truncated = true;
      break;
    }
    drawText(commands, {
      font: "F1",
      size: 9,
      x: left + 6,
      y,
      text: wrapped[0],
    });
    drawText(commands, {
      font: "F1",
      size: 9,
      x: 330,
      y,
      text: String(line.quantity),
    });
    drawText(commands, {
      font: "F1",
      size: 9,
      x: 375,
      y,
      text: formatIdrPlain(line.unit_price_idr),
    });
    drawText(commands, {
      font: "F1",
      size: 9,
      x: 470,
      y,
      text: formatIdrPlain(line.line_total_idr),
    });
    y -= 13;

    for (let i = 1; i < wrapped.length; i += 1) {
      drawText(commands, {
        font: "F1",
        size: 8.5,
        x: left + 6,
        y,
        text: wrapped[i],
        color: [0.25, 0.25, 0.25],
      });
      y -= 11;
    }
    drawLine(commands, left, y + 4, right, y + 4, 0.3, 0.85);
    y -= 6;
  }

  if (truncated) {
    drawText(commands, {
      font: "F1",
      size: 8.5,
      x: left + 6,
      y,
      text: "... item tambahan tersedia pada rincian sistem Properworks OS.",
      color: [0.35, 0.35, 0.35],
    });
    y -= 16;
  }

  y -= 12;
  drawLine(commands, 320, y + 8, right, y + 8, 0.6, 0.4);

  const summaryRows = [
    ["Subtotal", formatIdrPlain(invoice.subtotal_idr), false],
    ["Diskon", formatIdrPlain(invoice.discount_idr), false],
    ["Pajak", formatIdrPlain(invoice.tax_idr), false],
    ["TOTAL", formatIdrPlain(invoice.total_idr), true],
    ["Terbayar", formatIdrPlain(invoice.paid_idr), false],
    ["Sisa Tagihan", formatIdrPlain(invoice.balance_idr), true],
  ];

  for (const [label, value, bold] of summaryRows) {
    if (bold) {
      drawRect(commands, 320, y - 4, right - 320, 15, 0.94);
    }
    drawText(commands, {
      font: bold ? "F2" : "F1",
      size: bold ? 10 : 9.5,
      x: 328,
      y,
      text: label,
    });
    drawText(commands, {
      font: bold ? "F2" : "F1",
      size: bold ? 10 : 9.5,
      x: 455,
      y,
      text: value,
    });
    y -= 17;
  }

  // Footer
  drawLine(commands, left, 78, right, 78, 0.5, 0.7);
  drawText(commands, {
    font: "F1",
    size: 8.5,
    x: left,
    y: 62,
    text: "Data demo / validasi pajak mengikuti kebijakan resmi Properworks.",
    color: [0.35, 0.35, 0.35],
  });
  drawText(commands, {
    font: "F1",
    size: 8,
    x: left,
    y: 49,
    text: "Dokumen dibuat oleh Properworks OS (tanpa dependensi eksternal). Penerbitan invoice bukan bukti pelunasan.",
    color: [0.45, 0.45, 0.45],
  });

  const streamContent = `${commands.join("\n")}\n`;
  const streamLength = Buffer.byteLength(streamContent, "latin1");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
    `6 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamContent}endstream\nendobj\n`,
  ];

  const header = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const parts = [header];
  const offsets = [0];
  let currentOffset = Buffer.byteLength(header, "latin1");

  for (const obj of objects) {
    offsets.push(currentOffset);
    parts.push(obj);
    currentOffset += Buffer.byteLength(obj, "latin1");
  }

  const xrefOffset = currentOffset;
  const xrefLines = [
    `xref\n0 ${objects.length + 1}\n`,
    "0000000000 65535 f \n",
  ];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  parts.push(xrefLines.join(""), trailer);
  return Buffer.from(parts.join(""), "latin1");
}

export function renderInvoicePrintHtml(invoiceDetail) {
  const {
    invoice,
    lines = [],
    payments = [],
    workOrder,
    customer,
    vehicle,
  } = invoiceDetail;
  const statusBanner = resolveStatusBanner(invoice.status);
  const titleNumber = invoice.invoice_number || "DRAFT";
  const dateIso = invoice.issued_at || invoice.updated_at || invoice.created_at;
  const dateLabel = dateIso ? formatWibDateTime(dateIso) : "-";
  const validPayments = payments.filter((p) => p.status === "valid");

  const lineRowsHtml = lines
    .map(
      (line) => `
        <tr>
          <td>${escapeHtml(line.description)}</td>
          <td class="num">${escapeHtml(line.quantity)}</td>
          <td class="num">${escapeHtml(formatIdrPlain(line.unit_price_idr))}</td>
          <td class="num">${escapeHtml(formatIdrPlain(line.line_total_idr))}</td>
        </tr>`,
    )
    .join("");

  const paymentRowsHtml = validPayments.length
    ? validPayments
        .map(
          (p) => `
        <tr>
          <td>${escapeHtml(formatWibDateTime(p.paid_at))}</td>
          <td>${escapeHtml(p.method.toUpperCase())}</td>
          <td>${escapeHtml(p.reference || "-")}</td>
          <td class="num">${escapeHtml(formatIdrPlain(p.amount_idr))}</td>
        </tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">Belum ada pembayaran valid tercatat.</td></tr>`;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="text-scale" content="scale" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Invoice ${escapeHtml(titleNumber)} — Properworks Autodetailing Kediri</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 1.5rem; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 0.9375rem; line-height: 1.5; color: #111; background: #f4f4f5; }
    .sheet { max-width: 51.25rem; margin: 0 auto; background: #fff; padding: 2rem; border: 1px solid #e4e4e7; border-radius: 6px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; border-bottom: 2px solid #18181b; padding-bottom: 1rem; }
    h1 { margin: 0; font-size: clamp(1.125rem, 1rem + 0.5vw, 1.375rem); line-height: 1.25; text-wrap: balance; }
    .muted { color: #52525b; font-size: 0.875rem; }
    .badge { display: inline-block; padding: 0.25rem 0.625rem; border-radius: 4px; font-size: 0.75rem; line-height: 1.35; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; background: #f4f4f5; border: 1px solid #d4d4d8; }
    .banner { margin-top: 1rem; padding: 0.625rem 0.875rem; border-radius: 4px; font-weight: 700; font-size: 0.875rem; letter-spacing: 0.03em; background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; }
    .banner.void { background: #fee2e2; border-color: #ef4444; color: #991b1b; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(13.75rem, 1fr)); gap: 1rem; margin-top: 1.25rem; font-size: 0.875rem; }
    .label { font-size: 0.75rem; line-height: 1.35; text-transform: uppercase; letter-spacing: 0.06em; color: #52525b; margin-bottom: 0.25rem; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; margin-top: 1.25rem; font-size: 0.875rem; }
    th, td { border-bottom: 1px solid #e4e4e7; padding: 0.625rem 0.5rem; text-align: left; vertical-align: top; }
    th { background: #f4f4f5; font-size: 0.75rem; line-height: 1.35; text-transform: uppercase; letter-spacing: 0.04em; text-wrap: balance; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .totals { margin-left: auto; margin-top: 1.125rem; width: 20rem; max-width: 100%; }
    .totals td { padding: 0.375rem 0.5rem; }
    .totals tr.grand td { font-weight: 700; font-size: 1rem; background: #f4f4f5; border-top: 1px solid #18181b; }
    .section-title { margin-top: 1.625rem; font-size: 0.875rem; line-height: 1.35; text-transform: uppercase; letter-spacing: 0.05em; color: #3f3f46; text-wrap: balance; }
    .footer { margin-top: 1.75rem; padding-top: 0.75rem; border-top: 1px solid #e4e4e7; font-size: 0.75rem; line-height: 1.45; color: #52525b; }
    @media print {
      body { background: #fff; padding: 0; font-size: 0.875rem; }
      .sheet { border: none; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="header">
      <div>
        <h1>Properworks Autodetailing Kediri</h1>
        <p class="muted" style="margin:4px 0 0;">Kediri, Jawa Timur (Alamat resmi &amp; nomor WA bisnis menunggu G2)</p>
      </div>
      <div style="text-align:right;">
        <span class="badge">${escapeHtml(invoice.status === "final" ? "INVOICE FINAL" : invoice.status === "void" ? "VOID" : "DRAFT")}</span>
        <div style="margin-top:0.375rem;font-weight:700;font-size:0.9375rem;font-variant-numeric:tabular-nums;">${escapeHtml(invoice.invoice_number || "DRAFT (Belum Bernomor)")}</div>
        <div class="muted">${escapeHtml(dateLabel)}</div>
      </div>
    </header>

    ${statusBanner ? `<div class="banner${invoice.status === "void" ? " void" : ""}">${escapeHtml(statusBanner)}</div>` : ""}

    <section class="grid">
      <div>
        <div class="label">Pelanggan</div>
        <div><strong>${escapeHtml(customer?.full_name || "-")}</strong></div>
        <div class="muted">${escapeHtml(customer?.phone_display || "-")}</div>
        ${customer?.email ? `<div class="muted">${escapeHtml(customer.email)}</div>` : ""}
      </div>
      <div>
        <div class="label">Kendaraan &amp; Work Order</div>
        <div><strong>${escapeHtml(vehicle?.plate_number || "-")}</strong> — ${escapeHtml(vehicle?.make_model || "-")}</div>
        <div class="muted">WO: ${escapeHtml(workOrder?.wo_number || "-")}</div>
        ${invoice.external_pos_reference ? `<div class="muted">Ref POS: ${escapeHtml(invoice.external_pos_reference)}</div>` : ""}
      </div>
    </section>

    ${invoice.void_reason ? `<div class="banner void" style="margin-top:14px;">Alasan Void: ${escapeHtml(invoice.void_reason)}</div>` : ""}

    <table>
      <thead>
        <tr>
          <th>Deskripsi</th>
          <th class="num">Qty</th>
          <th class="num">Harga Satuan</th>
          <th class="num">Jumlah</th>
        </tr>
      </thead>
      <tbody>
        ${lineRowsHtml}
      </tbody>
    </table>

    <table class="totals">
      <tbody>
        <tr><td>Subtotal</td><td class="num">${escapeHtml(formatIdrPlain(invoice.subtotal_idr))}</td></tr>
        <tr><td>Diskon</td><td class="num">${escapeHtml(formatIdrPlain(invoice.discount_idr))}</td></tr>
        <tr><td>Pajak</td><td class="num">${escapeHtml(formatIdrPlain(invoice.tax_idr))}</td></tr>
        <tr class="grand"><td>TOTAL</td><td class="num">${escapeHtml(formatIdrPlain(invoice.total_idr))}</td></tr>
        <tr><td>Terbayar</td><td class="num">${escapeHtml(formatIdrPlain(invoice.paid_idr))}</td></tr>
        <tr class="grand"><td>Sisa Tagihan</td><td class="num">${escapeHtml(formatIdrPlain(invoice.balance_idr))}</td></tr>
      </tbody>
    </table>

    <h2 class="section-title">Riwayat Pembayaran Valid</h2>
    <table>
      <thead>
        <tr>
          <th>Waktu (WIB)</th>
          <th>Metode</th>
          <th>Referensi</th>
          <th class="num">Nominal</th>
        </tr>
      </thead>
      <tbody>
        ${paymentRowsHtml}
      </tbody>
    </table>

    <footer class="footer">
      <p style="margin:0;">Data demo / validasi pajak mengikuti kebijakan resmi Properworks. Penerbitan invoice bukan bukti pelunasan.</p>
    </footer>
  </article>
</body>
</html>`;
}
