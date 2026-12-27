import { useCallback, useEffect, useState } from "react";

import {
  type AuthUser,
  type DashboardSummaryResponse,
  type OperationsProfileResponse,
  OsApiError,
  type OsNavSection,
  type ServiceItem,
  formatIdr,
  formatWibDisplay,
  osFetch,
} from "./api-client";

interface DashboardSummaryPanelProps {
  user: AuthUser;
  services: ServiceItem[];
  servicesError: string | null;
  onRetryServices: () => void;
  onNavigate: (section: OsNavSection) => void;
  onSelectRecord?: (section: OsNavSection, recordId: string) => void;
}

export default function DashboardSummaryPanel({
  user,
  services,
  servicesError,
  onRetryServices,
  onNavigate,
  onSelectRecord,
}: DashboardSummaryPanelProps) {
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [profile, setProfile] = useState<OperationsProfileResponse | null>(
    null,
  );
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setSummaryError(null);
    setProfileError(null);
    const [sumRes, profRes] = await Promise.allSettled([
      osFetch<DashboardSummaryResponse>("/api/os/dashboard/summary"),
      osFetch<OperationsProfileResponse>("/api/os/operations/profile"),
    ]);
    if (sumRes.status === "fulfilled") {
      setSummary(sumRes.value);
    } else {
      setSummaryError(
        sumRes.reason instanceof OsApiError
          ? sumRes.reason.message
          : "Gagal memuat ringkasan operasional dashboard.",
      );
    }
    if (profRes.status === "fulfilled") {
      setProfile(profRes.value);
    } else {
      setProfileError(
        profRes.reason instanceof OsApiError
          ? profRes.reason.message
          : "Gagal memuat profil operasional dan kesiapan G2.",
      );
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const hasUnverifiedDemoPrices = services.some((s) => !s.price_verified);
  const workflowEntries = profile
    ? [profile.workflows.wash, profile.workflows.coating, profile.workflows.ppf]
    : [];

  return (
    <div className="space-y-[1.5rem]">
      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="flex flex-wrap items-start justify-between gap-[0.75rem]">
          <div>
            <div className="inline-flex items-center gap-[0.5rem] rounded-[0.2187rem] border border-amber-400/30 bg-amber-500/10 px-[0.625rem] py-[0.25rem] font-mono text-[0.75rem] text-amber-200 uppercase">
              {hasUnverifiedDemoPrices
                ? "DATA DEMO & CLIENT-REPORTED — Menunggu Sign-off G2"
                : "Operasional Workshop — WIB"}
            </div>
            <h2 className="mt-[0.75rem] text-[1.375rem] font-semibold text-white">
              Selamat datang, {user.name}
            </h2>
            <p className="mt-[0.3125rem] text-[0.9375rem] text-white/70">
              Ringkasan operasional deterministik dari database internal,
              dilengkapi Knowledge Base PIC dan Properworks Internal AI Agent
              (D32, read-only &amp; draft-only).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] text-white/85 transition hover:border-[#eaff00] hover:text-[#eaff00]"
          >
            Muat Ulang Ringkasan
          </button>
        </div>

        {summaryError ? (
          <div
            role="alert"
            className="mt-[1rem] rounded-[0.3125rem] border border-red-400/40 bg-red-500/15 px-[0.875rem] py-[0.625rem] text-[0.875rem] text-red-100"
          >
            {summaryError}
          </div>
        ) : !summary ? (
          <p className="mt-[1rem] text-[0.875rem] text-white/60">
            Menghitung ringkasan booking, Work Order, dan keuangan...
          </p>
        ) : (
          <div className="mt-[1.25rem] space-y-[1.125rem]">
            <div className="grid gap-[0.75rem] sm:grid-cols-2 xl:grid-cols-3">
              <button
                type="button"
                onClick={() => onNavigate("bookings")}
                className="cursor-pointer rounded-[0.4063rem] border border-white/10 bg-[#18181c] p-[1rem] text-left transition hover:border-[#eaff00]"
              >
                <span className="font-mono text-[0.75rem] text-white/60 uppercase">
                  Booking Pending
                </span>
                <div className="mt-[0.375rem] text-[1.75rem] font-semibold text-[#eaff00]">
                  {summary.bookings.pendingCount}
                </div>
                <span className="mt-[0.25rem] block text-[0.8125rem] text-white/65">
                  Perlu konfirmasi manual staf →
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("bookings")}
                className="cursor-pointer rounded-[0.4063rem] border border-white/10 bg-[#18181c] p-[1rem] text-left transition hover:border-[#eaff00]"
              >
                <span className="font-mono text-[0.75rem] text-white/60 uppercase">
                  Booking Hari Ini (WIB)
                </span>
                <div className="mt-[0.375rem] text-[1.75rem] font-semibold text-white">
                  {summary.bookings.todayCount}
                </div>
                <span className="mt-[0.25rem] block text-[0.8125rem] text-white/65">
                  Buka kalender staf →
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("work-orders")}
                className="cursor-pointer rounded-[0.4063rem] border border-white/10 bg-[#18181c] p-[1rem] text-left transition hover:border-[#eaff00]"
              >
                <span className="font-mono text-[0.75rem] text-white/60 uppercase">
                  WO Aktif / Terlambat
                </span>
                <div className="mt-[0.375rem] flex items-baseline gap-[0.5rem]">
                  <span className="text-[1.75rem] font-semibold text-white">
                    {summary.workOrders.activeCount}
                  </span>
                  <span
                    className={`font-mono text-[0.875rem] ${
                      summary.workOrders.overdueCount > 0
                        ? "text-red-300"
                        : "text-emerald-300"
                    }`}
                  >
                    / {summary.workOrders.overdueCount} terlambat
                  </span>
                </div>
                <span className="mt-[0.25rem] block text-[0.8125rem] text-white/65">
                  Lihat papan Work Order →
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("work-orders")}
                className="cursor-pointer rounded-[0.4063rem] border border-white/10 bg-[#18181c] p-[1rem] text-left transition hover:border-[#eaff00]"
              >
                <span className="font-mono text-[0.75rem] text-white/60 uppercase">
                  Siap Serah Terima
                </span>
                <div className="mt-[0.375rem] text-[1.75rem] font-semibold text-emerald-300">
                  {summary.workOrders.readyCount}
                </div>
                <span className="mt-[0.25rem] block text-[0.8125rem] text-white/65">
                  Lanjut QC / handover →
                </span>
              </button>

              {summary.finance !== null ? (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate("invoices")}
                    className="cursor-pointer rounded-[0.4063rem] border border-white/10 bg-[#18181c] p-[1rem] text-left transition hover:border-[#eaff00]"
                  >
                    <span className="font-mono text-[0.75rem] text-white/60 uppercase">
                      Invoice Final Belum Lunas
                    </span>
                    <div className="mt-[0.375rem] text-[1.75rem] font-semibold text-amber-200">
                      {summary.finance.unpaidFinalCount}
                    </div>
                    <span className="mt-[0.25rem] block text-[0.8125rem] text-white/75">
                      Sisa: {formatIdr(summary.finance.totalOutstandingIdr)} →
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate("invoices")}
                    className="cursor-pointer rounded-[0.4063rem] border border-white/10 bg-[#18181c] p-[1rem] text-left transition hover:border-[#eaff00]"
                  >
                    <span className="font-mono text-[0.75rem] text-white/60 uppercase">
                      Pembayaran Hari Ini (WIB)
                    </span>
                    <div className="mt-[0.375rem] text-[1.375rem] font-semibold text-emerald-200">
                      {formatIdr(summary.finance.paymentsTodayIdr)}
                    </div>
                    <span className="mt-[0.25rem] block text-[0.8125rem] text-white/65">
                      Buka modul Invoice &amp; Bayar →
                    </span>
                  </button>
                </>
              ) : null}
            </div>

            <div className="grid gap-[0.875rem] lg:grid-cols-2">
              <div className="rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[1rem]">
                <div className="flex items-center justify-between gap-[0.5rem]">
                  <h3 className="text-[1rem] font-semibold text-white">
                    Antrean Booking Pending
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate("bookings")}
                    className="cursor-pointer text-[0.8125rem] text-[#eaff00] hover:underline"
                  >
                    Kelola
                  </button>
                </div>
                {summary.bookings.pendingItems.length === 0 ? (
                  <p className="mt-[0.625rem] text-[0.8125rem] text-white/55">
                    Tidak ada booking pending saat ini.
                  </p>
                ) : (
                  <ul className="mt-[0.625rem] space-y-[0.4375rem] text-[0.8125rem]">
                    {summary.bookings.pendingItems.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectRecord
                              ? onSelectRecord("bookings", item.id)
                              : onNavigate("bookings")
                          }
                          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-[0.5rem] rounded-[0.25rem] border border-white/5 bg-[#121215] px-[0.6875rem] py-[0.5rem] text-left transition hover:border-[#eaff00]"
                        >
                          <div>
                            <span className="font-mono text-[0.75rem] text-[#eaff00]">
                              {item.reference_code}
                            </span>{" "}
                            <span className="text-white">
                              {item.service_name}
                            </span>
                            {item.display_name ? (
                              <span className="text-white/60">
                                {" "}
                                · {item.display_name}
                              </span>
                            ) : null}
                          </div>
                          <span className="font-mono text-[0.75rem] text-white/60">
                            {formatWibDisplay(item.preferred_start_at)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[1rem]">
                <div className="flex items-center justify-between gap-[0.5rem]">
                  <h3 className="text-[1rem] font-semibold text-white">
                    Prioritas Workshop (Terlambat &amp; Siap)
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate("work-orders")}
                    className="cursor-pointer text-[0.8125rem] text-[#eaff00] hover:underline"
                  >
                    Buka WO
                  </button>
                </div>
                {summary.workOrders.overdueItems.length === 0 &&
                summary.workOrders.readyItems.length === 0 ? (
                  <p className="mt-[0.625rem] text-[0.8125rem] text-white/55">
                    Tidak ada Work Order terlambat atau menunggu serah terima.
                  </p>
                ) : (
                  <ul className="mt-[0.625rem] space-y-[0.4375rem] text-[0.8125rem]">
                    {summary.workOrders.overdueItems.map((wo) => (
                      <li key={wo.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectRecord
                              ? onSelectRecord("work-orders", wo.id)
                              : onNavigate("work-orders")
                          }
                          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-[0.5rem] rounded-[0.25rem] border border-red-400/25 bg-red-500/10 px-[0.6875rem] py-[0.5rem] text-left transition hover:border-red-300"
                        >
                          <div>
                            <span className="font-mono text-[0.75rem] text-red-200">
                              {wo.wo_number}
                            </span>{" "}
                            <span className="text-white">
                              {wo.service_summary}
                            </span>
                            {wo.plate_number ? (
                              <span className="text-white/70">
                                {" "}
                                · {wo.plate_number}
                              </span>
                            ) : null}
                          </div>
                          <span className="rounded-[0.1563rem] bg-red-500/25 px-[0.4063rem] py-[0.0937rem] font-mono text-[0.75rem] text-red-100 uppercase">
                            Terlambat
                          </span>
                        </button>
                      </li>
                    ))}
                    {summary.workOrders.readyItems.map((wo) => (
                      <li key={wo.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectRecord
                              ? onSelectRecord("work-orders", wo.id)
                              : onNavigate("work-orders")
                          }
                          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-[0.5rem] rounded-[0.25rem] border border-emerald-400/25 bg-emerald-500/10 px-[0.6875rem] py-[0.5rem] text-left transition hover:border-emerald-300"
                        >
                          <div>
                            <span className="font-mono text-[0.75rem] text-emerald-200">
                              {wo.wo_number}
                            </span>{" "}
                            <span className="text-white">
                              {wo.service_summary}
                            </span>
                            {wo.plate_number ? (
                              <span className="text-white/70">
                                {" "}
                                · {wo.plate_number}
                              </span>
                            ) : null}
                          </div>
                          <span className="rounded-[0.1563rem] bg-emerald-500/25 px-[0.4063rem] py-[0.0937rem] font-mono text-[0.75rem] text-emerald-100 uppercase">
                            Siap
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {summary.finance !== null &&
            summary.finance.unpaidInvoices.length > 0 ? (
              <div className="rounded-[0.375rem] border border-amber-400/25 bg-[#18181c] p-[1rem]">
                <div className="flex items-center justify-between gap-[0.5rem]">
                  <h3 className="text-[1rem] font-semibold text-white">
                    Invoice Final Belum Lunas
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate("invoices")}
                    className="cursor-pointer text-[0.8125rem] text-[#eaff00] hover:underline"
                  >
                    Catat Pembayaran
                  </button>
                </div>
                <div className="mt-[0.625rem] overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[0.8125rem]">
                    <thead>
                      <tr className="border-b border-white/10 text-white/60">
                        <th className="py-[0.4375rem] pr-[0.625rem]">
                          No. Invoice
                        </th>
                        <th className="py-[0.4375rem] pr-[0.625rem]">
                          Pelanggan
                        </th>
                        <th className="py-[0.4375rem] pr-[0.625rem]">Plat</th>
                        <th className="py-[0.4375rem] pr-[0.625rem]">Total</th>
                        <th className="py-[0.4375rem]">Sisa Tagihan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.finance.unpaidInvoices.map((inv) => (
                        <tr
                          key={inv.id}
                          className="border-b border-white/5 text-white/85"
                        >
                          <td className="py-[0.5rem] pr-[0.625rem] font-mono text-[0.75rem] text-[#eaff00]">
                            <button
                              type="button"
                              onClick={() =>
                                onSelectRecord
                                  ? onSelectRecord("invoices", inv.id)
                                  : onNavigate("invoices")
                              }
                              className="cursor-pointer text-left hover:underline"
                            >
                              {inv.invoice_number || inv.wo_number}
                            </button>
                          </td>
                          <td className="py-[0.5rem] pr-[0.625rem]">
                            {inv.customer_name}
                          </td>
                          <td className="py-[0.5rem] pr-[0.625rem] font-mono text-[0.75rem]">
                            {inv.plate_number}
                          </td>
                          <td className="py-[0.5rem] pr-[0.625rem]">
                            {formatIdr(inv.total_idr)}
                          </td>
                          <td className="py-[0.5rem] font-semibold text-amber-200">
                            {formatIdr(inv.balance_idr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <p className="text-right font-mono text-[0.75rem] text-white/45">
              Diperbarui: {formatWibDisplay(summary.generatedAtWib)}
            </p>
          </div>
        )}
      </section>

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="flex flex-wrap items-center justify-between gap-[0.625rem]">
          <div>
            <h3 className="text-[1.125rem] font-semibold text-white">
              Alur Operasional Aktual &amp; Struktur Tim
            </h3>
            <p className="mt-[0.25rem] text-[0.875rem] text-white/65">
              Sumber: jawaban klien 27 Des 2026 (status client-reported,
              menunggu verifikasi PIC/G2).
            </p>
          </div>
          {profileError ? (
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white/85 hover:border-[#eaff00] hover:text-[#eaff00]"
            >
              Muat Ulang Profil
            </button>
          ) : null}
        </div>
        {profileError ? (
          <div
            role="alert"
            className="mt-[0.875rem] rounded-[0.3125rem] border border-red-400/40 bg-red-500/15 px-[0.875rem] py-[0.625rem] text-[0.875rem] text-red-100"
          >
            {profileError}
          </div>
        ) : !profile ? (
          <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
            Memuat SOP alur operasional workshop...
          </p>
        ) : (
          <div className="mt-[1rem] space-y-[1.125rem]">
            <div className="grid gap-[0.875rem] lg:grid-cols-3">
              {workflowEntries.map((wf) => (
                <div
                  key={wf.category}
                  className="rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[1rem]"
                >
                  <div className="flex items-center justify-between gap-[0.5rem]">
                    <span className="text-[1rem] font-semibold text-white">
                      {wf.label}
                    </span>
                    <span className="rounded-[0.1563rem] border border-[#eaff00]/40 bg-[#eaff00]/10 px-[0.4063rem] py-[0.0937rem] font-mono text-[0.75rem] text-[#eaff00]">
                      {wf.stages.length} tahap
                    </span>
                  </div>
                  <ol className="mt-[0.6875rem] list-decimal space-y-[0.3438rem] pl-[1.125rem] text-[0.8125rem] text-white/80">
                    {wf.stages.map((stage) => (
                      <li key={stage}>{stage}</li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>

            <div className="rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[1rem]">
              <div className="flex flex-wrap items-center justify-between gap-[0.5rem]">
                <h4 className="text-[1rem] font-semibold text-white">
                  Struktur Tim Workshop ({profile.totalStaffCount} Orang)
                </h4>
                <span className="rounded-[0.1563rem] border border-amber-400/40 bg-amber-500/10 px-[0.4688rem] py-[0.125rem] font-mono text-[0.75rem] text-amber-200">
                  Kewenangan P2: BELUM ADA
                </span>
              </div>
              <div className="mt-[0.6875rem] grid gap-[0.625rem] sm:grid-cols-2">
                {profile.teamStructure.map((group) => (
                  <div
                    key={group.id}
                    className="flex items-center justify-between gap-[0.625rem] rounded-[0.2813rem] border border-white/10 bg-[#121215] px-[0.75rem] py-[0.5625rem] text-[0.8125rem]"
                  >
                    <span className="text-white/85">{group.roleLabel}</span>
                    <span className="shrink-0 font-mono font-semibold text-[#eaff00]">
                      {group.count} orang
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {profile?.commercialContext ? (
        <section className="rounded-[0.5rem] border border-amber-400/25 bg-[#121215] p-[1.5rem]">
          <div className="flex flex-wrap items-center justify-between gap-[0.625rem]">
            <div>
              <h3 className="text-[1.125rem] font-semibold text-white">
                Kesiapan Data G2 — Masih BELUM ADA (Khusus Internal)
              </h3>
              <p className="mt-[0.25rem] text-[0.875rem] text-white/65">
                Daftar fakta klien 27 Des 2026 &amp; item yang belum boleh
                dikarang atau dipublikasikan sebelum sign-off G2.
              </p>
            </div>
            <span className="rounded-[0.1875rem] border border-amber-400/40 bg-amber-500/15 px-[0.5625rem] py-[0.1875rem] font-mono text-[0.75rem] text-amber-200">
              {profile.dataGaps.length} item BELUM ADA
            </span>
          </div>

          <div className="mt-[1rem] grid gap-[0.75rem] md:grid-cols-2 lg:grid-cols-3 text-[0.8125rem]">
            <div className="rounded-[0.3438rem] border border-white/10 bg-[#18181c] p-[0.875rem]">
              <span className="block font-mono text-[0.75rem] text-white/55 uppercase">
                Kebijakan Jadwal &amp; Volume
              </span>
              <p className="mt-[0.25rem] text-white">
                {profile.commercialContext.bookingPolicyLabel}
              </p>
              <p className="mt-[0.1563rem] text-white/70">
                Baru: {profile.commercialContext.monthlyNewCustomersRange} ·
                Berulang:{" "}
                {profile.commercialContext.monthlyRepeatCustomersRange}
              </p>
            </div>
            <div className="rounded-[0.3438rem] border border-white/10 bg-[#18181c] p-[0.875rem]">
              <span className="block font-mono text-[0.75rem] text-white/55 uppercase">
                Sistem Invoice Eksisting
              </span>
              <p className="mt-[0.25rem] text-white">
                {profile.commercialContext.invoiceSystemReported} (nama
                aplikasi: {profile.commercialContext.posAppName})
              </p>
              <p className="mt-[0.1563rem] text-white/70">
                Keputusan berdampingan vs ganti POS menunggu G2.
              </p>
            </div>
            <div className="rounded-[0.3438rem] border border-white/10 bg-[#18181c] p-[0.875rem]">
              <span className="block font-mono text-[0.75rem] text-white/55 uppercase">
                Pemasaran &amp; Batas D31
              </span>
              <p className="mt-[0.25rem] text-white">
                Biaya iklan dilaporkan:{" "}
                {formatIdr(profile.commercialContext.marketingSpendIdrReported)}{" "}
                (periode: {profile.commercialContext.marketingSpendPeriod})
              </p>
              <p className="mt-[0.1563rem] text-white/70">
                Kemitraan:{" "}
                {profile.commercialContext.partnershipsReported.join(", ")} ·{" "}
                {profile.commercialContext.d31PickupBoundary}
              </p>
            </div>
          </div>

          <div className="mt-[1.125rem] rounded-[0.375rem] border border-red-400/30 bg-red-500/10 p-[0.9375rem]">
            <h4 className="text-[1rem] font-semibold text-red-100">
              Produk &amp; Garansi Dilaporkan (Dilarang Tayang Publik Sebelum
              G2)
            </h4>
            <ul className="mt-[0.5625rem] space-y-[0.4375rem] text-[0.8125rem]">
              {profile.reportedProducts.map((prod) => (
                <li
                  key={prod.id}
                  className="flex flex-wrap items-center justify-between gap-[0.5rem] rounded-[0.25rem] border border-white/10 bg-black/35 px-[0.75rem] py-[0.5rem]"
                >
                  <div>
                    <strong className="text-white">
                      {prod.category.toUpperCase()}: {prod.brandReported} (
                      {prod.warrantyYearsReported} tahun dilaporkan)
                    </strong>
                    <p className="mt-[0.125rem] text-white/75">
                      {prod.verificationNote}
                    </p>
                  </div>
                  <span className="rounded-[0.1563rem] border border-red-400/50 bg-red-500/20 px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] text-red-100 uppercase">
                    {prod.publishable ? "Siap Publik" : "Blokir Publik"}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-[1.125rem] grid gap-[0.75rem] lg:grid-cols-3">
            {(["P0", "P1", "P2"] as const).map((prio) => {
              const items = profile.dataGaps.filter((g) => g.priority === prio);
              return (
                <div
                  key={prio}
                  className="rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.9375rem]"
                >
                  <div className="flex items-center justify-between gap-[0.375rem]">
                    <h4 className="font-mono text-[0.875rem] font-semibold text-[#eaff00]">
                      {prio} — Belum Ada ({items.length})
                    </h4>
                  </div>
                  <ul className="mt-[0.5625rem] space-y-[0.375rem] text-[0.8125rem] text-white/80">
                    {items.map((gap) => (
                      <li
                        key={gap.id}
                        className="rounded-[0.2187rem] border border-white/5 bg-[#121215] px-[0.5625rem] py-[0.4063rem]"
                      >
                        <span className="mr-[0.3125rem] font-mono text-[0.75rem] text-amber-200">
                          [BELUM ADA]
                        </span>
                        {gap.topic}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="flex flex-wrap items-center justify-between gap-[0.625rem]">
          <div>
            <h3 className="text-[1.125rem] font-semibold text-white">
              Katalog Layanan Workshop (4 Layanan Inti)
            </h3>
            <p className="mt-[0.25rem] text-[0.875rem] text-white/65">
              Seluruh estimasi harga berstatus belum terverifikasi sebelum
              sign-off G2 dari klien.
            </p>
          </div>
          {servicesError ? (
            <button
              type="button"
              onClick={onRetryServices}
              className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white/85 hover:border-[#eaff00] hover:text-[#eaff00]"
            >
              Coba Muat Ulang
            </button>
          ) : null}
        </div>
        {servicesError ? (
          <div
            role="alert"
            className="mt-[0.875rem] rounded-[0.3125rem] border border-red-400/40 bg-red-500/15 px-[0.875rem] py-[0.625rem] text-[0.875rem] text-red-100"
          >
            {servicesError}
          </div>
        ) : null}
        <div className="mt-[1rem] grid gap-[0.875rem] md:grid-cols-2">
          {services.map((svc) => (
            <div
              key={svc.id}
              className="rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[1.125rem]"
            >
              <div className="flex items-center justify-between gap-[0.625rem]">
                <span className="font-mono text-[0.75rem] text-[#eaff00]">
                  {svc.code}
                </span>
                <span className="rounded-[0.1875rem] border border-white/15 px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] text-white/70 uppercase">
                  {svc.category}
                </span>
              </div>
              <div className="mt-[0.5rem] text-[1.0625rem] font-semibold text-white">
                {svc.name}
              </div>
              <div className="mt-[0.375rem] flex flex-wrap items-center justify-between gap-[0.5rem] text-[0.875rem] text-white/70">
                <span>Durasi default: {svc.default_duration_min} menit</span>
                <span>
                  {formatIdr(svc.estimated_price_idr)}{" "}
                  {svc.price_verified ? "" : "(Estimasi Demo — Belum G2)"}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
