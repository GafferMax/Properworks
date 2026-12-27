import {
  type BookingItem,
  type BookingStatus,
  type InvoiceItem,
  type PaymentItem,
  type WorkOrderItem,
  addDaysWibDateInput,
  isoToWibInputParts,
  osFetch,
} from "../os/api-client";

export const periods = {
  day: "Harian",
  week: "7 hari",
  month: "30 hari",
  year: "12 bulan",
};
export type Period = keyof typeof periods;
export const statuses: Record<BookingStatus, string> = {
  confirmed: "Dikonfirmasi",
  checked_in: "Check-in",
  pending: "Menunggu",
  declined: "Ditolak",
  cancelled: "Dibatalkan",
  rescheduled: "Dijadwal ulang",
};

export function startDate(end: string, period: Period) {
  if (period === "year") {
    const date = new Date(`${end.slice(0, 7)}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 11);
    return date.toISOString().slice(0, 10);
  }
  return addDaysWibDateInput(
    end,
    period === "day" ? 0 : period === "week" ? -6 : -29,
  );
}

export function scheduledAt(row: BookingItem) {
  return row.confirmed_start_at || row.preferred_start_at;
}

// The OS list endpoint returns overlapping appointments and caps each response
// at 300. Partition by start date in WIB so overnight appointments count once.
export async function loadBookings(
  from: string,
  to: string,
  signal: AbortSignal,
): Promise<BookingItem[]> {
  const params = new URLSearchParams({ fromDate: from, toDate: to });
  const { bookings } = await osFetch<{ bookings: BookingItem[] }>(
    `/api/os/bookings?${params}`,
    { signal, cache: "no-store" },
  );
  if (bookings.length === 300) {
    if (from === to)
      throw new Error(
        "Batas 300 booking per hari tercapai. Ringkasan tidak lengkap.",
      );
    const middle = new Date((Date.parse(from) + Date.parse(to)) / 2)
      .toISOString()
      .slice(0, 10);
    const earlier = await loadBookings(from, middle, signal);
    const later = await loadBookings(
      addDaysWibDateInput(middle, 1),
      to,
      signal,
    );
    return [...earlier, ...later];
  }
  return bookings.filter((row) => {
    const { date } = isoToWibInputParts(scheduledAt(row));
    return date >= from && date <= to;
  });
}

export function trend(rows: BookingItem[], from: string, period: Period) {
  const count = { day: 24, week: 7, month: 30, year: 12 }[period];
  const bins = Array.from({ length: count }, (_, index) => {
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
    return { label, web: 0, manual: 0 };
  });
  for (const row of rows) {
    const { date, time } = isoToWibInputParts(scheduledAt(row));
    let index = (Date.parse(date) - Date.parse(from)) / 86400000;
    if (period === "day") index = Number(time.slice(0, 2));
    if (period === "year")
      index = (Number(date.slice(5, 7)) - Number(from.slice(5, 7)) + 12) % 12;
    if (row.source === "guest_web") bins[index].web++;
    else bins[index].manual++;
  }
  return bins;
}

export async function loadWorkOrdersAll(
  signal?: AbortSignal,
): Promise<WorkOrderItem[]> {
  const { workOrders } = await osFetch<{ workOrders: WorkOrderItem[] }>(
    "/api/os/work-orders",
    { signal, cache: "no-store" },
  );
  return workOrders;
}

export async function loadInvoicesAll(
  signal?: AbortSignal,
): Promise<InvoiceItem[]> {
  const { invoices } = await osFetch<{ invoices: InvoiceItem[] }>(
    "/api/os/invoices",
    { signal, cache: "no-store" },
  );
  return invoices;
}

export async function loadPaymentsRange(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<PaymentItem[]> {
  const params = new URLSearchParams({ fromDate: from, toDate: to });
  const { payments } = await osFetch<{ payments: PaymentItem[] }>(
    `/api/os/payments?${params}`,
    { signal, cache: "no-store" },
  );
  if (payments.length === 500 && from < to) {
    const middle = new Date((Date.parse(from) + Date.parse(to)) / 2)
      .toISOString()
      .slice(0, 10);
    const earlier = await loadPaymentsRange(from, middle, signal);
    const later = await loadPaymentsRange(
      addDaysWibDateInput(middle, 1),
      to,
      signal,
    );
    const seen = new Set<string>();
    const merged: PaymentItem[] = [];
    for (const row of [...earlier, ...later]) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      merged.push(row);
    }
    return merged;
  }
  return payments;
}
