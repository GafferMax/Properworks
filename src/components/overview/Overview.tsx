import { useCallback, useEffect, useRef, useState } from "react";
import { SITE } from "../../content/properworks";
import { AccountView } from "./AccountView";
import { AgentView } from "./AgentView";
import { BookingsView } from "./BookingsView";
import { Charts } from "./Charts";
import { CustomersView } from "./CustomersView";
import { type Glyph, Icon } from "./Icon";
import { InvoicesView } from "./InvoicesView";
import { KnowledgeView } from "./KnowledgeView";
import { LoginView } from "./LoginView";
import { SettingsView } from "./SettingsView";
import {
  Transactions,
  exportCsv,
  exportInvoicesCsv,
  exportWorkOrdersCsv,
} from "./Transactions";
import { WorkOrdersView } from "./WorkOrdersView";
import {
  type OverviewView,
  VIEW_LABELS,
  canOpenView,
  parseInitialView,
  resolveView,
} from "./access";
import { buildFinanceTrend, buildSevenBins, isInWibRange } from "./analytics";
import {
  type AgentCitationItem,
  type AuthUser,
  type BookingItem,
  type InvoiceItem,
  OsApiError,
  type PaymentItem,
  type ServiceItem,
  type WorkOrderItem,
  formatIdr,
  osFetch,
  setUnauthorizedHandler,
  todayWibDateInput,
} from "./api-client";
import {
  type BookingStart,
  type Period,
  loadBookings,
  loadConfirmedBookings,
  loadInvoicesAll,
  loadPaymentsRange,
  loadWorkOrdersAll,
  parseBookingStart,
  periods,
  scheduledAt,
  startDate,
  trend,
} from "./bookings";
import { ROLE_LABELS } from "./labels";
import { signOut } from "./session";
import { usePendingBookings } from "./use-pending-bookings";

type Session = { user: AuthUser; permissions: string[] };

const MENU: [Glyph, OverviewView][] = [
  ["home", "overview"],
  ["calendar", "bookings"],
  ["wrench", "work-orders"],
  ["customers", "customers"],
  ["bill", "invoices"],
  ["sparkle", "agent"],
  ["book", "knowledge"],
  ["settings", "settings"],
];

function Sidebar({
  session,
  view,
  setView,
  activeWoCount,
  unpaidInvoiceCount,
  pendingBookings,
  close,
}: {
  session: Session;
  view: OverviewView;
  setView: (v: OverviewView) => void;
  activeWoCount: number;
  unpaidInvoiceCount: number;
  pendingBookings: number;
  close?: () => void;
}) {
  const badges: Partial<Record<OverviewView, [number, string]>> = {
    bookings: [pendingBookings, "nav-badge nav-badge-accent"],
    "work-orders": [activeWoCount, "nav-badge"],
    invoices: [unpaidInvoiceCount, "nav-badge nav-badge-accent"],
  };

  function navTo(next: OverviewView) {
    setView(next);
    close?.();
  }

  return (
    <div className="rail">
      <img
        className="ov-logo"
        src={SITE.logo.large}
        width={SITE.logo.width}
        height={SITE.logo.height}
        alt=""
      />
      <div className="identity">
        <button type="button" onClick={() => navTo("overview")}>
          <span>
            <small>Workshop</small>Properworks OS
          </span>
        </button>
        {close ? (
          <button type="button" aria-label="Tutup menu" onClick={close}>
            <Icon name="close" />
          </button>
        ) : (
          <Icon name="right" size={19} />
        )}
      </div>
      <nav>
        <div className="group">
          <div>Menu utama</div>
          {MENU.filter(([, item]) =>
            canOpenView(item, session.permissions),
          ).map(([icon, item]) => {
            const [count, badgeClass] = badges[item] ?? [0, ""];
            return (
              <button
                type="button"
                key={item}
                aria-current={view === item ? "page" : undefined}
                onClick={() => navTo(item)}
              >
                <Icon name={icon} />
                <span>{VIEW_LABELS[item]}</span>
                {count > 0 && <span className={badgeClass}>{count}</span>}
              </button>
            );
          })}
        </div>
        <div className="group">
          <div>Tautan</div>
          <a href="/" onClick={close}>
            <Icon name="right" />
            Web publik
          </a>
        </div>
      </nav>
      <button
        type="button"
        className="identity profile"
        aria-label={`Akun saya, ${session.user.name}`}
        aria-current={view === "account" ? "page" : undefined}
        onClick={() => navTo("account")}
      >
        <div className="avatar">{session.user.name[0]}</div>
        <span>
          {session.user.name}
          <small>{ROLE_LABELS[session.user.role]}</small>
        </span>
        <Icon name="right" size={18} />
      </button>
    </div>
  );
}

function Metrics({
  rows,
  workOrders,
  invoices,
  payments,
  canViewFinance,
  from,
  end,
}: {
  rows: BookingItem[];
  workOrders: WorkOrderItem[];
  invoices: InvoiceItem[];
  payments: PaymentItem[];
  canViewFinance: boolean;
  from: string;
  end: string;
}) {
  const activeWos = workOrders.filter(
    (w) => w.status !== "handed_over" && w.status !== "cancelled",
  );
  const readyWos = workOrders.filter((w) => w.status === "ready");
  const woInPeriod = workOrders.filter((w) =>
    isInWibRange(w.checked_in_at, from, end),
  );

  const pendingBookings = rows.filter((r) => r.status === "pending").length;
  const confirmedBookings = rows.filter(
    (r) => r.status === "confirmed" || r.status === "rescheduled",
  ).length;
  const checkedInBookings = rows.filter(
    (r) => r.status === "checked_in",
  ).length;

  const cards: Array<{
    label: string;
    valueText: string;
    bins: number[];
    detail: string;
    icon: Glyph;
    isMoney?: boolean;
  }> = canViewFinance
    ? (() => {
        const validPaymentsInPeriod = payments.filter(
          (p) => p.status === "valid" && isInWibRange(p.paid_at, from, end),
        );
        const revenueInPeriod = validPaymentsInPeriod.reduce(
          (sum, p) => sum + p.amount_idr,
          0,
        );
        const finalInvoices = invoices.filter((i) => i.status === "final");
        const unpaidInvoices = finalInvoices.filter((i) => i.balance_idr > 0);
        const draftInvoices = invoices.filter((i) => i.status === "draft");
        const paidInPeriodCount = finalInvoices.filter(
          (i) =>
            i.balance_idr === 0 &&
            isInWibRange(i.issued_at || i.updated_at, from, end),
        ).length;
        const outstandingIdr = unpaidInvoices.reduce(
          (sum, i) => sum + i.balance_idr,
          0,
        );
        return [
          {
            label: "Pendapatan",
            valueText: formatIdr(revenueInPeriod),
            bins: buildSevenBins(
              validPaymentsInPeriod.map((p) => ({
                iso: p.paid_at,
                value: p.amount_idr,
              })),
              from,
              end,
            ),
            detail: `${validPaymentsInPeriod.length} pembayaran · ${paidInPeriodCount} lunas`,
            icon: "cash",
            isMoney: true,
          },
          {
            label: "Piutang aktif",
            valueText: formatIdr(outstandingIdr),
            bins: buildSevenBins(
              unpaidInvoices.map((i) => ({
                iso: i.issued_at || i.created_at,
                value: i.balance_idr,
              })),
              from,
              end,
            ),
            detail: `${unpaidInvoices.length} belum lunas · ${draftInvoices.length} draft`,
            icon: "bill",
            isMoney: true,
          },
          {
            label: "Work Order",
            valueText: woInPeriod.length.toLocaleString("id-ID"),
            bins: buildSevenBins(
              woInPeriod.map((w) => ({ iso: w.checked_in_at, value: 1 })),
              from,
              end,
            ),
            detail: `${activeWos.length} aktif · ${readyWos.length} siap ambil`,
            icon: "wrench",
          },
          {
            label: "Booking",
            valueText: rows.length.toLocaleString("id-ID"),
            bins: buildSevenBins(
              rows.map((r) => ({ iso: scheduledAt(r), value: 1 })),
              from,
              end,
            ),
            detail: `${pendingBookings} menunggu · ${confirmedBookings} konfirmasi`,
            icon: "calendar",
          },
        ];
      })()
    : (() => {
        const inProgressWos = workOrders.filter(
          (w) => w.status === "in_progress" || w.status === "qc",
        );
        const qcPassedWos = activeWos.filter((w) => w.qc_passed);
        const deliveryCount = readyWos.filter(
          (w) => w.delivery_requested,
        ).length;
        const handedInPeriod = workOrders.filter(
          (w) =>
            w.status === "handed_over" &&
            isInWibRange(w.handed_over_at, from, end),
        );
        return [
          {
            label: "WO Aktif",
            valueText: activeWos.length.toLocaleString("id-ID"),
            bins: buildSevenBins(
              woInPeriod.map((w) => ({ iso: w.checked_in_at, value: 1 })),
              from,
              end,
            ),
            detail: `${woInPeriod.length} masuk periode ini`,
            icon: "wrench",
          },
          {
            label: "Pengerjaan & QC",
            valueText: inProgressWos.length.toLocaleString("id-ID"),
            bins: buildSevenBins(
              inProgressWos.map((w) => ({ iso: w.checked_in_at, value: 1 })),
              from,
              end,
            ),
            detail: `${qcPassedWos.length} WO aktif lulus QC`,
            icon: "shield",
          },
          {
            label: "Siap Ambil",
            valueText: readyWos.length.toLocaleString("id-ID"),
            bins: buildSevenBins(
              handedInPeriod.map((w) => ({
                iso: w.handed_over_at || w.checked_in_at,
                value: 1,
              })),
              from,
              end,
            ),
            detail: deliveryCount
              ? `${deliveryCount} minta diantar · ${handedInPeriod.length} selesai periode ini`
              : `${handedInPeriod.length} selesai periode ini`,
            icon: "check",
          },
          {
            label: "Jadwal Booking",
            valueText: rows.length.toLocaleString("id-ID"),
            bins: buildSevenBins(
              rows.map((r) => ({ iso: scheduledAt(r), value: 1 })),
              from,
              end,
            ),
            detail: `${confirmedBookings} konfirmasi · ${checkedInBookings} check-in`,
            icon: "calendar",
          },
        ];
      })();

  return (
    <div className="metrics">
      {cards.map((card) => {
        const max = Math.max(1, ...card.bins);
        return (
          <section key={card.label}>
            <div className="surface">
              <h2>{card.label}</h2>
              <div>
                <b className={card.isMoney ? "metric-money" : undefined}>
                  {card.valueText}
                </b>
              </div>
              <div className="spark" aria-hidden="true">
                {card.bins.map((bin, i) => (
                  <span
                    key={`bin-${i + 1}`}
                    style={{ height: `${8 + (bin / max) * 92}%` }}
                  />
                ))}
              </div>
            </div>
            <footer>
              <Icon name={card.icon} size={18} />
              {card.detail}
            </footer>
          </section>
        );
      })}
    </div>
  );
}

/** Unmounting the dashboard on sign-out drops everything the last user loaded. */
export default function Overview() {
  const [signedOut, setSignedOut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const endSession = useCallback((message: string | null) => {
    setNotice(message);
    setSignedOut(true);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => endSession(null));
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  async function handleSignOut() {
    const message = await signOut();
    window.history.replaceState({}, "", window.location.pathname);
    endSession(message);
  }

  return signedOut ? (
    <LoginView notice={notice} onSignedIn={() => setSignedOut(false)} />
  ) : (
    <Dashboard onSignOut={handleSignOut} />
  );
}

function Dashboard({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const drawer = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  const [view, setViewState] = useState<OverviewView>(() =>
    parseInitialView(window.location.search),
  );
  const [selectedWoId, setSelectedWoId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("wo"),
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("invoice"),
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null,
  );
  const [bookingStart, setBookingStart] = useState<BookingStart | null>(() =>
    parseBookingStart(window.location.search),
  );
  const [checkInBookingId, setCheckInBookingId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("checkinBooking"),
  );

  const [search, setSearch] = useState("");
  const [end, setEnd] = useState(todayWibDateInput);
  const [period, setPeriod] = useState<Period>("month");
  const [revision, setRevision] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const [data, setData] = useState<{
    session: Session;
    rows: BookingItem[];
    confirmedBookings: BookingItem[];
    workOrders: WorkOrderItem[];
    invoices: InvoiceItem[];
    payments: PaymentItem[];
    services: ServiceItem[];
    from: string;
    end: string;
    period: Period;
    revision: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);

  const from = startDate(end, period);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  const handleServiceSaved = useCallback((saved: ServiceItem) => {
    setData(
      (current) =>
        current && {
          ...current,
          services: current.services.map((service) =>
            service.id === saved.id ? saved : service,
          ),
        },
    );
  }, []);

  /** A restored database may not know this session any more. */
  const refreshSession = useCallback(async () => {
    try {
      await osFetch<Session>("/api/os/auth/me", { cache: "no-store" });
    } catch (err) {
      if (err instanceof OsApiError && err.status === 401) return false;
      // Any other failure is shown by the reload below.
    }
    refresh();
    return true;
  }, [refresh]);

  const clearSelectedCustomer = useCallback(
    () => setSelectedCustomerId(null),
    [],
  );

  const clearBookingStart = useCallback(() => setBookingStart(null), []);

  const setView = useCallback((next: OverviewView) => {
    setViewState(next);
    const url = new URL(window.location.href);
    url.searchParams.delete("booking");
    url.searchParams.delete("action");
    if (next === "overview") {
      url.searchParams.delete("view");
    } else {
      url.searchParams.set("view", next);
    }
    window.history.replaceState({}, "", url.toString());
  }, []);

  const { count: pendingBookings, check: checkPendingBookings } =
    usePendingBookings(
      data?.session.permissions.includes("bookings:write") ?? false,
    );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    setSyncing(true);
    async function load() {
      try {
        const session = await osFetch<Session>("/api/os/auth/me", {
          signal,
          cache: "no-store",
        });
        if (
          !session.permissions.includes("dashboard:read") ||
          !session.permissions.includes("bookings:read")
        ) {
          setError("Akun ini tidak memiliki akses dashboard Properworks OS.");
          setData(null);
          return;
        }
        const canViewFinance =
          session.permissions.includes("invoices:read") &&
          session.permissions.includes("payments:read");

        const [
          rows,
          workOrders,
          svcRes,
          invoices,
          payments,
          confirmedBookings,
        ] = await Promise.all([
          loadBookings(from, end, signal),
          loadWorkOrdersAll(signal),
          osFetch<{ services: ServiceItem[] }>("/api/os/services", {
            signal,
            cache: "no-store",
          }),
          canViewFinance
            ? loadInvoicesAll(signal)
            : Promise.resolve<InvoiceItem[]>([]),
          canViewFinance
            ? loadPaymentsRange(from, end, signal)
            : Promise.resolve<PaymentItem[]>([]),
          session.permissions.includes("work_orders:checkin")
            ? loadConfirmedBookings(signal)
            : Promise.resolve<BookingItem[]>([]),
        ]);

        if (!signal.aborted) {
          setData({
            session,
            rows,
            confirmedBookings,
            workOrders,
            invoices,
            payments,
            services: svcRes.services,
            from,
            end,
            period,
            revision,
          });
        }
      } catch (err) {
        if (signal.aborted) return;
        if (err instanceof OsApiError && err.status === 401) return;
        setError(
          err instanceof Error
            ? err.message
            : "Gagal memuat data dashboard Properworks OS.",
        );
      } finally {
        if (!signal.aborted) setSyncing(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [from, end, period, revision]);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        !drawer.current?.open
      ) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }
    const desktop = window.matchMedia("(min-width: 84.4375em)");
    function closeDrawer() {
      if (desktop.matches) drawer.current?.close();
    }
    function resume() {
      if (document.visibilityState === "visible") refresh();
    }
    desktop.addEventListener("change", closeDrawer);
    window.addEventListener("keydown", focusSearch);
    document.addEventListener("visibilitychange", resume);
    return () => {
      desktop.removeEventListener("change", closeDrawer);
      window.removeEventListener("keydown", focusSearch);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);

  if (!data)
    return (
      <main className="loading">
        <output>{error || "Memuat dashboard Properworks OS…"}</output>
        {error && (
          <>
            <label>
              Pilih hari lain{" "}
              <input
                type="date"
                value={end}
                min="2001-01-01"
                max="2099-12-31"
                onChange={(e) => {
                  if (e.target.value && e.target.validity.valid) {
                    setEnd(e.target.value);
                    setPeriod("day");
                  }
                }}
              />
            </label>
            <button className="primary" type="button" onClick={refresh}>
              Coba lagi
            </button>
            <button
              className="ov-btn"
              type="button"
              onClick={() => void onSignOut()}
            >
              Keluar
            </button>
          </>
        )}
      </main>
    );

  const { session, rows, workOrders, invoices, payments, services } = data;
  const activeServices = services.filter((service) => service.active);
  const user = session.user;
  const hasCustomers = session.permissions.includes("customers:read");
  const canWriteBooking = session.permissions.includes("bookings:write");
  const canCheckIn = session.permissions.includes("work_orders:checkin");
  const canViewFinance =
    session.permissions.includes("invoices:read") &&
    session.permissions.includes("payments:read");

  const resolvedView = resolveView(view, session.permissions);

  const activeWoCount = workOrders.filter(
    (w) => w.status !== "handed_over" && w.status !== "cancelled",
  ).length;
  const unpaidInvoiceCount = invoices.filter(
    (i) => i.status === "final" && i.balance_idr > 0,
  ).length;

  const bookings =
    hasCustomers && pendingOnly
      ? rows.filter((row) => row.status === "pending")
      : rows;

  function openWorkOrder(woId: string) {
    setSelectedWoId(woId);
    setView("work-orders");
  }

  function openInvoice(invoiceId: string) {
    if (!canViewFinance) return;
    setSelectedInvoiceId(invoiceId);
    setView("invoices");
  }

  function openBookings(start: BookingStart | null) {
    setBookingStart(start);
    setView("bookings");
  }

  function startBookingCheckIn(bookingId: string) {
    if (!canCheckIn) return;
    setCheckInBookingId(bookingId);
    setView("work-orders");
  }

  function handleAgentCitation(citation: AgentCitationItem) {
    if (citation.kind === "work_order") {
      openWorkOrder(citation.id);
      return;
    }
    if (citation.kind === "invoice" && canViewFinance) {
      openInvoice(citation.id);
      return;
    }
    if (citation.kind === "knowledge") {
      setView("knowledge");
      return;
    }
    if (citation.kind === "booking") {
      openBookings({ bookingId: citation.id });
      return;
    }
    if (citation.kind === "customer") {
      setSelectedCustomerId(citation.id);
      setView("customers");
    }
  }

  return (
    <div id="overview">
      <aside>
        <Sidebar
          session={session}
          view={resolvedView}
          setView={setView}
          activeWoCount={activeWoCount}
          unpaidInvoiceCount={unpaidInvoiceCount}
          pendingBookings={pendingBookings}
        />
      </aside>
      <dialog
        ref={drawer}
        aria-label="Menu utama"
        onKeyDown={(e) => {
          if (e.key === "Escape") drawer.current?.close();
        }}
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current?.close();
        }}
      >
        <Sidebar
          session={session}
          view={resolvedView}
          setView={setView}
          activeWoCount={activeWoCount}
          unpaidInvoiceCount={unpaidInvoiceCount}
          pendingBookings={pendingBookings}
          close={() => drawer.current?.close()}
        />
      </dialog>
      <main>
        <div className="toolbar">
          <button
            type="button"
            className="mobile"
            aria-label="Buka menu"
            onClick={() => {
              drawer.current?.showModal();
              drawer.current?.querySelector(".rail")?.scrollTo(0, 0);
            }}
          >
            <Icon name="menu" />
          </button>
          <div className="breadcrumb">
            Dashboard <Icon name="right" size={16} />
            <span>{VIEW_LABELS[resolvedView]}</span>
          </div>
          <label className="search">
            <Icon name="search" />
            <input
              ref={searchInput}
              type="search"
              aria-label="Cari di dashboard"
              placeholder={
                resolvedView === "invoices"
                  ? "Cari invoice, WO, pelanggan..."
                  : resolvedView === "work-orders"
                    ? "Cari Work Order, plat, layanan..."
                    : resolvedView === "customers"
                      ? "Cari nama, nomor WA, atau plat nomor..."
                      : resolvedView === "bookings"
                        ? "Cari booking, nama, nomor WA, plat..."
                        : "Cari transaksi, WO, booking..."
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && resolvedView === "overview") {
                  document.getElementById("bookings")?.scrollIntoView();
                }
              }}
            />
            <kbd>
              {navigator.userAgent.includes("Macintosh") ? "⌘" : "Ctrl"}
            </kbd>
            <kbd>K</kbd>
          </label>
          {hasCustomers && (
            <button
              type="button"
              title="Booking menunggu"
              aria-label="Booking menunggu"
              aria-pressed={pendingOnly}
              onClick={() => {
                setView("overview");
                setPendingOnly(!pendingOnly);
                setTimeout(() => {
                  document.getElementById("bookings")?.scrollIntoView();
                }, 0);
              }}
            >
              <Icon name="bell" />
            </button>
          )}
          <button
            type="button"
            title={syncing ? "Menyinkronkan..." : "Muat ulang"}
            aria-label="Muat ulang"
            className={syncing ? "is-spinning" : undefined}
            onClick={refresh}
          >
            <Icon name="refresh" />
          </button>
          <button
            type="button"
            className="avatar"
            aria-label="Akun saya"
            onClick={() => setView("account")}
          >
            {user.name[0]}
          </button>
        </div>

        <div className="content" key={user.id}>
          {error && (
            <div role="alert" className="ov-banner ov-banner-err">
              <span>{error}</span>
              <button type="button" onClick={refresh}>
                Coba lagi
              </button>
            </div>
          )}

          {pendingBookings > 0 && resolvedView !== "bookings" && (
            <div className="ov-banner ov-banner-ok">
              <output>
                {pendingBookings} permintaan booking menunggu jawaban.
              </output>
              <button
                type="button"
                className="ov-link"
                onClick={() => openBookings(null)}
              >
                Buka booking
              </button>
            </div>
          )}

          {resolvedView === "work-orders" ? (
            <WorkOrdersView
              workOrders={workOrders}
              confirmedBookings={data.confirmedBookings}
              services={activeServices}
              permissions={session.permissions}
              search={search}
              initialWoId={selectedWoId}
              initialCheckInBookingId={checkInBookingId}
              onClearInitialCheckIn={() => setCheckInBookingId(null)}
              onOpenInvoice={openInvoice}
              onRefreshAll={refresh}
            />
          ) : resolvedView === "customers" ? (
            <CustomersView
              permissions={session.permissions}
              search={search}
              initialCustomerId={selectedCustomerId}
              onClearInitialCustomer={clearSelectedCustomer}
              refreshKey={data.revision}
            />
          ) : resolvedView === "bookings" ? (
            <BookingsView
              permissions={session.permissions}
              services={activeServices}
              search={search}
              start={bookingStart}
              onStartHandled={clearBookingStart}
              onOpenCheckIn={startBookingCheckIn}
              onListLoaded={checkPendingBookings}
              refreshKey={data.revision}
              onRefreshAll={refresh}
            />
          ) : resolvedView === "invoices" ? (
            <InvoicesView
              invoices={invoices}
              permissions={session.permissions}
              search={search}
              initialInvoiceId={selectedInvoiceId}
              onOpenWorkOrder={openWorkOrder}
              onRefreshAll={refresh}
            />
          ) : resolvedView === "agent" ? (
            <AgentView
              permissions={session.permissions}
              onNavigateCitation={handleAgentCitation}
              onApplyBookingDraft={(draft) =>
                openBookings({ form: true, draft })
              }
            />
          ) : resolvedView === "knowledge" ? (
            <KnowledgeView permissions={session.permissions} search={search} />
          ) : resolvedView === "settings" ? (
            <SettingsView
              currentUser={user}
              services={services}
              onServiceSaved={handleServiceSaved}
              onSessionRefresh={refreshSession}
            />
          ) : resolvedView === "account" ? (
            <AccountView user={user} onSignOut={onSignOut} />
          ) : (
            <>
              <div className="heading">
                <h1>Selamat datang, {user.name.split(" ")[0]}</h1>
                <div className="filters">
                  <select
                    aria-label="Periode"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value as Period)}
                  >
                    {Object.entries(periods).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <label>
                    <Icon name="calendar" size={20} />
                    {new Date(`${end}T00:00:00Z`).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "UTC",
                    })}
                    <input
                      type="date"
                      aria-label="Tanggal akhir WIB"
                      value={end}
                      min="2001-01-01"
                      max="2099-12-31"
                      onChange={(e) => {
                        if (e.target.value && e.target.validity.valid)
                          setEnd(e.target.value);
                      }}
                    />
                  </label>
                </div>
                {canCheckIn && (
                  <button
                    className="ov-btn ov-heading-btn"
                    type="button"
                    onClick={() => {
                      setCheckInBookingId(null);
                      setView("work-orders");
                    }}
                  >
                    <Icon name="wrench" size={18} />
                    Check-in WO
                  </button>
                )}
                <button
                  className="primary"
                  type="button"
                  disabled={
                    canViewFinance
                      ? !invoices.length && !rows.length
                      : !workOrders.length && !rows.length
                  }
                  onClick={() => {
                    if (canViewFinance && invoices.length) {
                      exportInvoicesCsv(invoices);
                    } else if (workOrders.length) {
                      exportWorkOrdersCsv(workOrders, hasCustomers);
                    } else {
                      exportCsv(rows, hasCustomers);
                    }
                  }}
                >
                  <Icon name="file" />
                  Ekspor CSV
                </button>
              </div>
              <Metrics
                rows={rows}
                workOrders={workOrders}
                invoices={invoices}
                payments={payments}
                canViewFinance={canViewFinance}
                from={data.from}
                end={data.end}
              />
              <Charts
                rows={rows}
                workOrders={workOrders}
                invoices={invoices}
                payments={payments}
                bookingBins={trend(rows, data.from, data.period)}
                financeBins={buildFinanceTrend(
                  invoices,
                  payments,
                  data.from,
                  data.period,
                )}
                canViewFinance={canViewFinance}
                period={period}
                dataPeriod={data.period}
                setPeriod={setPeriod}
                from={data.from}
                end={data.end}
              />
              <Transactions
                search={search}
                records={bookings}
                workOrders={workOrders}
                invoices={invoices}
                hasCustomers={hasCustomers}
                canWrite={canWriteBooking}
                canCheckIn={canCheckIn}
                canViewFinance={canViewFinance}
                pendingOnly={hasCustomers && pendingOnly}
                clearPending={() => setPendingOnly(false)}
                onOpenWorkOrder={openWorkOrder}
                onOpenInvoice={openInvoice}
                onStartCheckIn={startBookingCheckIn}
                onNewBooking={() => openBookings({ form: true })}
                onOpenBooking={(bookingId) => openBookings({ bookingId })}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
