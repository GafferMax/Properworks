import { useState } from "react";
import {
  type BookingItem,
  type InvoiceItem,
  type PaymentItem,
  type WorkOrderItem,
  formatIdr,
  formatIdrCompact,
} from "../os/api-client";
import { Icon } from "./Icon";
import {
  type FinanceBin,
  groupInvoiceRevenueByService,
  groupPaymentsByMethod,
  groupWorkOrdersByStatus,
} from "./analytics";
import { type Period, periods, type trend } from "./bookings";

export function Caption({ title, info }: { title: string; info: string }) {
  return (
    <h2>
      {title}
      <span title={info} className="info">
        i
      </span>
    </h2>
  );
}

function ChartHeader({ title, info }: { title: string; info: string }) {
  const [open, setOpen] = useState(false);
  return (
    <header>
      <Caption title={title} info={info} />
      <button
        type="button"
        className="round"
        aria-label={`Info ${title}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        <Icon name="more" size={18} />
      </button>
      {open && <div className="note">{info}</div>}
    </header>
  );
}

function niceIdrStep(rawMax: number): number {
  const target = Math.max(100_000, rawMax) / 6;
  const magnitudes = [
    25_000, 50_000, 100_000, 200_000, 250_000, 500_000, 1_000_000, 2_000_000,
    5_000_000, 10_000_000, 25_000_000, 50_000_000, 100_000_000,
  ];
  for (const step of magnitudes) {
    if (step >= target) return step;
  }
  return Math.ceil(target / 100_000_000) * 100_000_000;
}

type BookingBins = ReturnType<typeof trend>;

function BookingPlot({ bins }: { bins: BookingBins }) {
  const lastActive = bins.reduce(
    (found, b, i) => (b.web + b.manual > 0 ? i : found),
    Math.floor((bins.length - 1) / 2),
  );
  const [index, setIndex] = useState(lastActive);
  const max = Math.max(1, ...bins.map((bin) => bin.web + bin.manual));
  const step = Math.ceil(max / 6);
  const height = (value: number) => (value / (step * 6)) * 400;
  const bin = bins[Math.min(index, bins.length - 1)];
  const left = ((Math.min(index, bins.length - 1) + 0.5) / bins.length) * 100;
  const width = 912 / bins.length;
  const cellWidth = width / Math.max(1, Math.round(width / 16));
  const stride = bins.length === 7 ? 1 : bins.length / 6;
  return (
    <div className="sales-plot">
      <div className="scale">
        {[6, 5, 4, 3, 2, 1, 0].map((n) => (
          <span key={n}>{n * step}</span>
        ))}
      </div>
      <div className="matrix">
        <svg
          aria-hidden="true"
          width="100%"
          height="100%"
          viewBox="0 0 912 400"
          preserveAspectRatio="none"
        >
          <defs>
            {["#393836", "#716f6c", "#fa7719"].map((color) => (
              <pattern
                key={color}
                id={`bcell${color.slice(1)}`}
                patternUnits="userSpaceOnUse"
                width={cellWidth}
                height="16"
              >
                <rect
                  width={Math.max(2, cellWidth - 2.6)}
                  height="13.4"
                  rx="1.2"
                  fill={color}
                />
              </pattern>
            ))}
          </defs>
          <rect width="912" height="400" fill="url(#bcell393836)" />
          {bins.map(({ web, manual, label }, i) => (
            <g key={label}>
              <rect
                x={i * width}
                y={400 - height(web + manual)}
                width={Math.max(2, width - 2)}
                height={height(web + manual)}
                fill="url(#bcell716f6c)"
              />
              <rect
                x={i * width}
                y={400 - height(manual)}
                width={Math.max(2, width - 2)}
                height={height(manual)}
                fill="url(#bcellfa7719)"
              />
            </g>
          ))}
        </svg>
        <input
          type="range"
          aria-label="Titik tren booking"
          min={0}
          max={bins.length - 1}
          value={Math.min(index, bins.length - 1)}
          aria-valuetext={`${bin.label}, web ${bin.web}, manual ${bin.manual}`}
          onChange={(e) => setIndex(e.target.valueAsNumber)}
        />
        <div
          className={left > 50 ? "marker flip" : "marker"}
          style={{ left: `${left}%` }}
        >
          <div className="tip">
            <div>{bin.label}</div>
            <p>
              <i />
              Web <strong>{bin.web}</strong>
            </p>
            <p>
              <i />
              Manual <strong>{bin.manual}</strong>
            </p>
          </div>
        </div>
      </div>
      <div className="months">
        {bins
          .filter((_, i) => i % stride === Math.floor(stride / 2))
          .map((item) => (
            <span key={item.label}>{item.label.split(" ")[0]}</span>
          ))}
      </div>
    </div>
  );
}

function FinancePlot({ bins }: { bins: FinanceBin[] }) {
  const lastActive = bins.reduce(
    (found, b, i) => (b.billedIdr + b.paidIdr > 0 ? i : found),
    Math.floor((bins.length - 1) / 2),
  );
  const [index, setIndex] = useState(lastActive);
  const rawMax = Math.max(
    0,
    ...bins.map((bin) => Math.max(bin.billedIdr, bin.paidIdr)),
  );
  const step = niceIdrStep(rawMax);
  const height = (value: number) => Math.min(400, (value / (step * 6)) * 400);
  const safeIndex = Math.min(index, bins.length - 1);
  const bin = bins[safeIndex];
  const left = ((safeIndex + 0.5) / bins.length) * 100;
  const width = 912 / bins.length;
  const halfWidth = Math.max(2, (width - 3) / 2);
  const cellWidth = Math.max(4, width / Math.max(2, Math.round(width / 14)));
  const stride = bins.length === 7 ? 1 : bins.length / 6;

  return (
    <div className="sales-plot finance-plot">
      <div className="scale">
        {[6, 5, 4, 3, 2, 1, 0].map((n) => (
          <span key={n}>{formatIdrCompact(n * step)}</span>
        ))}
      </div>
      <div className="matrix">
        <svg
          aria-hidden="true"
          width="100%"
          height="100%"
          viewBox="0 0 912 400"
          preserveAspectRatio="none"
        >
          <defs>
            {["#393836", "#716f6c", "#fa7719"].map((color) => (
              <pattern
                key={color}
                id={`fcell${color.slice(1)}`}
                patternUnits="userSpaceOnUse"
                width={cellWidth}
                height="16"
              >
                <rect
                  width={Math.max(2, cellWidth - 2.4)}
                  height="13.4"
                  rx="1.2"
                  fill={color}
                />
              </pattern>
            ))}
          </defs>
          <rect width="912" height="400" fill="url(#fcell393836)" />
          {bins.map(({ billedIdr, paidIdr, label }, i) => {
            const billedH = height(billedIdr);
            const paidH = height(paidIdr);
            return (
              <g key={label}>
                {billedH > 0 && (
                  <rect
                    x={i * width}
                    y={400 - billedH}
                    width={halfWidth}
                    height={billedH}
                    fill="url(#fcell716f6c)"
                  />
                )}
                {paidH > 0 && (
                  <rect
                    x={i * width + halfWidth + 1}
                    y={400 - paidH}
                    width={halfWidth}
                    height={paidH}
                    fill="url(#fcellfa7719)"
                  />
                )}
              </g>
            );
          })}
        </svg>
        <input
          type="range"
          aria-label="Titik grafik pendapatan dan transaksi"
          min={0}
          max={bins.length - 1}
          value={safeIndex}
          aria-valuetext={`${bin.label}, tagihan ${formatIdr(bin.billedIdr)}, terbayar ${formatIdr(bin.paidIdr)}`}
          onChange={(e) => setIndex(e.target.valueAsNumber)}
        />
        <div
          className={left > 50 ? "marker flip" : "marker"}
          style={{ left: `${left}%` }}
        >
          <div className="tip tip-wide">
            <div>{bin.label}</div>
            <p>
              <i />
              Tagihan <strong>{formatIdrCompact(bin.billedIdr)}</strong>
              <span className="tip-sub">({bin.invoiceCount})</span>
            </p>
            <p>
              <i />
              Masuk <strong>{formatIdrCompact(bin.paidIdr)}</strong>
              <span className="tip-sub">({bin.paymentCount})</span>
            </p>
          </div>
        </div>
      </div>
      <div className="months">
        {bins
          .filter((_, i) => i % stride === Math.floor(stride / 2))
          .map((item) => (
            <span key={item.label}>{item.label.split(" ")[0]}</span>
          ))}
      </div>
    </div>
  );
}

type BreakdownMode =
  | "method"
  | "service_revenue"
  | "wo_status"
  | "service_name"
  | "referral_channel";

interface Props {
  rows: BookingItem[];
  workOrders: WorkOrderItem[];
  invoices: InvoiceItem[];
  payments: PaymentItem[];
  bookingBins: BookingBins;
  financeBins: FinanceBin[];
  canViewFinance: boolean;
  period: Period;
  dataPeriod: Period;
  setPeriod: (period: Period) => void;
  from: string;
  end: string;
}

export function Charts({
  rows,
  workOrders,
  invoices,
  payments,
  bookingBins,
  financeBins,
  canViewFinance,
  period,
  dataPeriod,
  setPeriod,
  from,
  end,
}: Props) {
  const [plotMode, setPlotMode] = useState<"finance" | "bookings">(
    canViewFinance ? "finance" : "bookings",
  );
  const resolvedPlotMode = canViewFinance ? plotMode : "bookings";

  const [by, setBy] = useState<BreakdownMode>(
    canViewFinance ? "method" : "wo_status",
  );
  const resolvedBy: BreakdownMode =
    !canViewFinance && (by === "method" || by === "service_revenue")
      ? "wo_status"
      : by;

  const [expanded, setExpanded] = useState(false);

  const totalPaidInPeriod = financeBins.reduce((s, b) => s + b.paidIdr, 0);

  let ranked: Array<{ label: string; value: number; count: number }> = [];
  let isCurrencyBreakdown = false;
  let breakdownHeading = "Total";

  if (resolvedBy === "method") {
    ranked = groupPaymentsByMethod(payments, from, end);
    isCurrencyBreakdown = true;
    breakdownHeading = "Pembayaran masuk";
  } else if (resolvedBy === "service_revenue") {
    ranked = groupInvoiceRevenueByService(invoices, from, end, workOrders);
    isCurrencyBreakdown = true;
    breakdownHeading = "Tagihan final";
  } else if (resolvedBy === "wo_status") {
    ranked = groupWorkOrdersByStatus(workOrders);
    breakdownHeading = "Total Work Order";
  } else {
    const amounts = new Map<string, number>();
    for (const row of rows) {
      const name =
        resolvedBy === "service_name"
          ? row.service_name
          : {
              direct: "Langsung",
              whatsapp: "WhatsApp",
              sales_dealer: "Sales dealer",
              repeat: "Pelanggan lama",
            }[row.referral_channel];
      amounts.set(name, (amounts.get(name) ?? 0) + 1);
    }
    ranked = Array.from(amounts.entries())
      .map(([label, value]) => ({ label, value, count: value }))
      .sort((a, b) => b.value - a.value);
    breakdownHeading = "Total booking";
  }

  const breakdownTotal = ranked.reduce((sum, item) => sum + item.value, 0);
  const bars = ranked.slice(0, 12);
  const max = bars[0]?.value || 1;

  return (
    <div className="charts" id="reports">
      <section className="sales">
        <ChartHeader
          title={
            resolvedPlotMode === "finance"
              ? "Grafik pendapatan & transaksi"
              : "Tren booking"
          }
          info={
            resolvedPlotMode === "finance"
              ? `Perbandingan nilai tagihan invoice final dan pembayaran valid masuk (${from} s.d. ${end} WIB). Geser kursor grafik untuk melihat rincian tiap titik waktu.`
              : `Jadwal mulai ${from} sampai ${end} WIB, sesuai akses staf. Pilih kolom untuk melihat sumber booking.`
          }
        />
        <div className="surface">
          <div className="legend">
            <span>
              {resolvedPlotMode === "finance" ? (
                <>
                  Pendapatan <b>{formatIdr(totalPaidInPeriod)}</b>
                </>
              ) : (
                <>
                  Total booking <b>{rows.length}</b>
                </>
              )}
            </span>
            <div className="keys">
              {resolvedPlotMode === "finance" ? (
                <>
                  <span>
                    <i />
                    Tagihan final
                  </span>
                  <span>
                    <i />
                    Pembayaran masuk
                  </span>
                </>
              ) : (
                <>
                  <span>
                    <i />
                    Web
                  </span>
                  <span>
                    <i />
                    Manual
                  </span>
                </>
              )}
            </div>
            <div className="legend-controls">
              {canViewFinance && (
                <div className="segments segments-mode">
                  <button
                    type="button"
                    aria-pressed={resolvedPlotMode === "finance"}
                    onClick={() => setPlotMode("finance")}
                  >
                    Pendapatan
                  </button>
                  <button
                    type="button"
                    aria-pressed={resolvedPlotMode === "bookings"}
                    onClick={() => setPlotMode("bookings")}
                  >
                    Booking
                  </button>
                </div>
              )}
              <div className="segments">
                {(Object.keys(periods) as Period[]).map((item) => (
                  <button
                    type="button"
                    key={item}
                    aria-pressed={period === item}
                    onClick={() => setPeriod(item)}
                  >
                    {periods[item]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {resolvedPlotMode === "finance" ? (
            <FinancePlot
              key={`fin-${dataPeriod}-${from}-${end}`}
              bins={financeBins}
            />
          ) : (
            <BookingPlot
              key={`bk-${dataPeriod}-${from}-${end}`}
              bins={bookingBins}
            />
          )}
        </div>
      </section>
      <section className="breakdown">
        <ChartHeader
          title={
            canViewFinance ? "Distribusi transaksi" : "Distribusi operasional"
          }
          info={
            canViewFinance
              ? "Ringkasan pembayaran per metode, pendapatan invoice final per layanan, status Work Order, dan distribusi booking."
              : "Distribusi Work Order dan jadwal booking operasional sesuai izin teknisi."
          }
        />
        <div className="surface">
          <div className="category">
            <div>
              {breakdownHeading}
              <b>
                {isCurrencyBreakdown
                  ? formatIdr(breakdownTotal)
                  : breakdownTotal.toLocaleString("id-ID")}
              </b>
            </div>
            <select
              aria-label="Kelompok distribusi"
              value={resolvedBy}
              onChange={(e) => setBy(e.target.value as BreakdownMode)}
            >
              {canViewFinance && (
                <>
                  <option value="method">Metode bayar (IDR)</option>
                  <option value="service_revenue">Layanan (IDR)</option>
                </>
              )}
              <option value="wo_status">Status Work Order</option>
              <option value="service_name">Booking · Layanan</option>
              <option value="referral_channel">Booking · Sumber info</option>
            </select>
          </div>
          <button
            className="insight"
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
          >
            <span>
              <Icon name="team" size={19} />
            </span>
            {expanded ? "Tampilkan grafik" : "Lihat rincian"}
            <Icon name="right" size={17} />
          </button>
          {ranked.length === 0 ? (
            <p className="empty">Belum ada data pada periode ini</p>
          ) : expanded ? (
            <ul className="ranking">
              {ranked.map((item) => (
                <li key={item.label}>
                  <span>
                    {item.label}
                    {isCurrencyBreakdown ? (
                      <small className="rank-sub">{item.count} transaksi</small>
                    ) : null}
                  </span>
                  <strong>
                    {isCurrencyBreakdown ? formatIdr(item.value) : item.value}
                  </strong>
                </li>
              ))}
            </ul>
          ) : (
            <div className="bars" aria-label="Grafik distribusi">
              {bars.map((item) => (
                <div
                  key={item.label}
                  title={`${item.label} · ${
                    isCurrencyBreakdown
                      ? `${formatIdr(item.value)} (${item.count} transaksi)`
                      : item.value
                  }`}
                >
                  <strong>
                    {isCurrencyBreakdown
                      ? formatIdrCompact(item.value)
                      : item.value}
                  </strong>
                  <span className="track">
                    <i style={{ height: `${(item.value / max) * 100}%` }} />
                  </span>
                  <span className="bar-title">{item.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
