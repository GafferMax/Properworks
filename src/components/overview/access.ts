export type OverviewView =
  | "overview"
  | "work-orders"
  | "bookings"
  | "customers"
  | "settings"
  | "invoices"
  | "agent"
  | "knowledge"
  | "account";

/** Every listed permission is needed; the server checks them again. */
const VIEW_PERMISSIONS: Record<OverviewView, string[]> = {
  overview: [],
  "work-orders": ["work_orders:read"],
  bookings: ["bookings:read"],
  customers: ["customers:read"],
  settings: ["users:manage"],
  invoices: ["invoices:read", "payments:read"],
  agent: ["agent:use"],
  knowledge: ["knowledge:read"],
  account: [],
};

export const VIEW_LABELS: Record<OverviewView, string> = {
  overview: "Ringkasan",
  "work-orders": "Work Order",
  bookings: "Booking & Kalender",
  customers: "Pelanggan & Mobil",
  settings: "Pengaturan",
  invoices: "Invoice & Bayar",
  agent: "AI Agent",
  knowledge: "Knowledge & SOP",
  account: "Akun Saya",
};

export function canOpenView(view: OverviewView, permissions: string[]) {
  return VIEW_PERMISSIONS[view].every((name) => permissions.includes(name));
}

export function resolveView(
  view: OverviewView,
  permissions: string[],
): OverviewView {
  return canOpenView(view, permissions) ? view : "overview";
}

export function parseInitialView(search: string): OverviewView {
  const params = new URLSearchParams(search);
  const requested = params.get("view");
  const known = Object.keys(VIEW_PERMISSIONS) as OverviewView[];
  return (
    known.find((view) => view === requested) ??
    (params.get("checkinBooking") ? "work-orders" : "overview")
  );
}
