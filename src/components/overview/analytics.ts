import type {
  InvoiceItem,
  PaymentItem,
  PaymentMethod,
  WorkOrderItem,
  WorkOrderStatus,
} from "./api-client";
import type { Period } from "./bookings";

const wibDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const wibTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function toWibParts(iso: string): { date: string; time: string } {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return { date: "", time: "00:00" };
  }
  const rawTime = wibTimeFormatter.format(dt);
  return {
    date: wibDateFormatter.format(dt),
    time: rawTime.startsWith("24:") ? `00:${rawTime.slice(3)}` : rawTime,
  };
}

export const WO_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  checked_in: "Check-in",
  in_progress: "Dikerjakan",
  qc: "Tahap QC",
  ready: "Siap Ambil",
  handed_over: "Serah Terima",
  cancelled: "Dibatalkan",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Tunai",
  transfer: "Transfer",
  qris: "QRIS",
  card: "Kartu",
  other: "Lainnya",
};

export function invoiceDisplayStatus(inv: InvoiceItem): {
  key: "draft" | "paid" | "unpaid" | "void";
  label: string;
} {
  if (inv.status === "draft") return { key: "draft", label: "Draft" };
  if (inv.status === "void") return { key: "void", label: "Void" };
  if (inv.balance_idr === 0) return { key: "paid", label: "Lunas" };
  return { key: "unpaid", label: "Belum Lunas" };
}

export interface FinanceBin {
  label: string;
  billedIdr: number;
  paidIdr: number;
  invoiceCount: number;
  paymentCount: number;
}

export function resolveBinIndex(
  iso: string,
  from: string,
  period: Period,
  count: number,
): number {
  const { date, time } = toWibParts(iso);
  if (!date) return -1;
  let index = Math.floor((Date.parse(date) - Date.parse(from)) / 86_400_000);
  if (period === "day") {
    if (date !== from) return -1;
    index = Number(time.slice(0, 2));
  } else if (period === "year") {
    const startYear = Number(from.slice(0, 4));
    const startMonth = Number(from.slice(5, 7));
    const rowYear = Number(date.slice(0, 4));
    const rowMonth = Number(date.slice(5, 7));
    index = (rowYear - startYear) * 12 + (rowMonth - startMonth);
  }
  if (index < 0 || index >= count) return -1;
  return index;
}

export function buildFinanceTrend(
  invoices: InvoiceItem[],
  payments: PaymentItem[],
  from: string,
  period: Period,
): FinanceBin[] {
  const count = { day: 24, week: 7, month: 30, year: 12 }[period];
  const bins: FinanceBin[] = Array.from({ length: count }, (_, index) => {
    const date = new Date(`${from}T00:00:00Z`);
    if (period === "year") date.setUTCMonth(date.getUTCMonth() + index);
    else if (period !== "day") date.setUTCDate(date.getUTCDate() + index);
    const label =
      period === "day"
        ? `${String(index).padStart(2, "0")}:00`
        : date.toLocaleDateString("id-ID", {
            day: period === "year" ? undefined : "numeric",
            month: "short",
            year: period === "year" ? "numeric" : undefined,
            timeZone: "UTC",
          });
    return {
      label,
      billedIdr: 0,
      paidIdr: 0,
      invoiceCount: 0,
      paymentCount: 0,
    };
  });

  for (const inv of invoices) {
    if (inv.status !== "final" || !inv.issued_at) continue;
    const idx = resolveBinIndex(inv.issued_at, from, period, count);
    if (idx === -1) continue;
    bins[idx].billedIdr += inv.total_idr;
    bins[idx].invoiceCount += 1;
  }

  for (const pay of payments) {
    if (pay.status !== "valid" || !pay.paid_at) continue;
    const idx = resolveBinIndex(pay.paid_at, from, period, count);
    if (idx === -1) continue;
    bins[idx].paidIdr += pay.amount_idr;
    bins[idx].paymentCount += 1;
  }

  return bins;
}

export function buildSevenBins(
  timestampsWithAmounts: Array<{ iso: string; value: number }>,
  from: string,
  end: string,
): number[] {
  const startMs = Date.parse(`${from}T00:00:00+07:00`);
  const spanMs = Math.max(
    1,
    Date.parse(`${end}T00:00:00+07:00`) - startMs + 86_400_000,
  );
  const bins = Array.from({ length: 7 }, () => 0);
  for (const item of timestampsWithAmounts) {
    const ms = Date.parse(item.iso);
    if (Number.isNaN(ms)) continue;
    const index = Math.floor(((ms - startMs) * 7) / spanMs);
    if (index >= 0 && index < 7) {
      bins[index] += item.value;
    }
  }
  return bins;
}

export function isInWibRange(
  iso: string | null | undefined,
  from: string,
  end: string,
): boolean {
  if (!iso) return false;
  const { date } = toWibParts(iso);
  return Boolean(date) && date >= from && date <= end;
}

export function groupPaymentsByMethod(
  payments: PaymentItem[],
  from: string,
  end: string,
): Array<{ label: string; value: number; count: number }> {
  const totals = new Map<string, { value: number; count: number }>();
  for (const pay of payments) {
    if (pay.status !== "valid") continue;
    if (!isInWibRange(pay.paid_at, from, end)) continue;
    const label = PAYMENT_METHOD_LABELS[pay.method] || pay.method;
    const prev = totals.get(label) ?? { value: 0, count: 0 };
    totals.set(label, {
      value: prev.value + pay.amount_idr,
      count: prev.count + 1,
    });
  }
  return Array.from(totals.entries())
    .map(([label, stats]) => ({ label, ...stats }))
    .sort((a, b) => b.value - a.value);
}

export function groupInvoiceRevenueByService(
  invoices: InvoiceItem[],
  from: string,
  end: string,
  workOrders: WorkOrderItem[] = [],
): Array<{ label: string; value: number; count: number }> {
  const woServiceMap = new Map(
    workOrders.map((wo) => [wo.id, wo.service_summary]),
  );
  const totals = new Map<string, { value: number; count: number }>();
  for (const inv of invoices) {
    if (inv.status !== "final") continue;
    if (!isInWibRange(inv.issued_at || inv.created_at, from, end)) continue;
    const label =
      woServiceMap.get(inv.work_order_id) ||
      inv.wo_number ||
      "Layanan Workshop";
    const prev = totals.get(label) ?? { value: 0, count: 0 };
    totals.set(label, {
      value: prev.value + inv.total_idr,
      count: prev.count + 1,
    });
  }
  return Array.from(totals.entries())
    .map(([label, stats]) => ({ label, ...stats }))
    .sort((a, b) => b.value - a.value);
}

export function groupWorkOrdersByStatus(
  workOrders: WorkOrderItem[],
): Array<{ label: string; value: number; count: number }> {
  const counts = new Map<string, number>();
  for (const wo of workOrders) {
    const label = WO_STATUS_LABELS[wo.status] || wo.status;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, value: count, count }))
    .sort((a, b) => b.value - a.value);
}

export function isWorkOrderOverdue(
  wo: Pick<WorkOrderItem, "status" | "estimated_end_at">,
  nowMs: number,
): boolean {
  return (
    wo.status !== "handed_over" &&
    wo.status !== "cancelled" &&
    wo.estimated_end_at !== null &&
    Date.parse(wo.estimated_end_at) < nowMs
  );
}
