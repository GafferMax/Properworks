import { resolveBinIndex } from "./analytics.ts";
import {
  type BookingItem,
  type BookingPrefillDraft,
  type BookingStatus,
  type InvoiceItem,
  type PaymentItem,
  type WorkOrderItem,
  addDaysWibDateInput,
  isoToWibInputParts,
  osFetch,
} from "./api-client.ts";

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
    const index = resolveBinIndex(scheduledAt(row), from, period, count);
    if (index < 0) continue;
    if (row.source === "guest_web") bins[index].web++;
    else bins[index].manual++;
  }
  return bins;
}

/** The server answers with at most this many rows per list, newest first. */
const LIST_CAP = 300;

/** Adds rows the capped list left out, newest first, each row once. */
function appendMissing<T extends { id: string }>(
  newest: T[],
  older: T[][],
  dateOf: (row: T) => string,
): T[] {
  const seen = new Set(newest.map((row) => row.id));
  const missing = older.flat().filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  missing.sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  return [...newest, ...missing];
}

/** The newest work orders, plus every older one that is still open. */
export async function loadWorkOrdersAll(
  signal?: AbortSignal,
): Promise<WorkOrderItem[]> {
  const load = async (query: string) => {
    const { workOrders } = await osFetch<{ workOrders: WorkOrderItem[] }>(
      `/api/os/work-orders${query}`,
      { signal, cache: "no-store" },
    );
    return workOrders;
  };
  const newest = await load("");
  if (newest.length < LIST_CAP) return newest;
  const open = await Promise.all(
    ["checked_in", "in_progress", "qc", "ready"].map((status) =>
      load(`?status=${status}`),
    ),
  );
  return appendMissing(newest, open, (row) => row.checked_in_at);
}

/** The newest invoices, plus every older one that is unpaid or a draft. */
export async function loadInvoicesAll(
  signal?: AbortSignal,
): Promise<InvoiceItem[]> {
  const load = async (query: string) => {
    const { invoices } = await osFetch<{ invoices: InvoiceItem[] }>(
      `/api/os/invoices${query}`,
      { signal, cache: "no-store" },
    );
    return invoices;
  };
  const newest = await load("");
  if (newest.length < LIST_CAP) return newest;
  const open = await Promise.all([
    load("?unpaidOnly=1"),
    load("?status=draft"),
  ]);
  return appendMissing(newest, open, (row) => row.created_at);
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
  if (payments.length === 300) {
    if (from === to) {
      throw new Error(
        "Batas 300 pembayaran per hari tercapai. Ringkasan tidak lengkap.",
      );
    }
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

/** Check-in must also list bookings outside the period shown on the overview. */
export async function loadConfirmedBookings(
  signal: AbortSignal,
): Promise<BookingItem[]> {
  const { bookings } = await osFetch<{ bookings: BookingItem[] }>(
    "/api/os/bookings?status=confirmed",
    { signal, cache: "no-store" },
  );
  return bookings;
}

export function matchesBookingSearch(row: BookingItem, search: string) {
  const term = search.trim().toLowerCase();
  if (!term) return true;
  return [
    row.reference_code,
    row.service_name,
    row.plate_number,
    row.make_model,
    row.customer_name,
    row.guest_name,
    row.customer_phone,
    row.guest_phone,
  ].some((value) => value?.toLowerCase().includes(term));
}

/** What the bookings screen opens first: one booking, or the form with a draft. */
export interface BookingStart {
  bookingId?: string;
  form?: true;
  draft?: BookingPrefillDraft;
}

export function parseBookingStart(search: string): BookingStart | null {
  const params = new URLSearchParams(search);
  if (params.get("view") !== "bookings") return null;
  const bookingId = params.get("booking");
  if (bookingId) return { bookingId };
  return params.get("action") === "new" ? { form: true } : null;
}
