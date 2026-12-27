import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  type AuthUser,
  type BookingStatus,
  type CustomerDetailResponse,
  type CustomerItem,
  OsApiError,
  formatWibDisplay,
  osFetch,
} from "./api-client";

interface CustomersPanelProps {
  user: AuthUser;
  permissions: string[];
  initialCustomerId?: string | null;
  onClearInitialCustomer?: () => void;
}

const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Dikonfirmasi",
  declined: "Ditolak",
  rescheduled: "Reschedule",
  cancelled: "Dibatalkan",
  checked_in: "Check-in",
};

export default function CustomersPanel({
  permissions,
  initialCustomerId,
  onClearInitialCustomer,
}: CustomersPanelProps) {
  const canWrite = permissions.includes("customers:write");

  const listReqRef = useRef(0);
  const detailReqRef = useRef(0);
  const activeSelectedIdRef = useRef<string | null>(null);

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [consentOnly, setConsentOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialCustomerId || null,
  );
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [promoConsent, setPromoConsent] = useState(false);
  const [promoOptOut, setPromoOptOut] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);

  const [plateNumber, setPlateNumber] = useState("");
  const [makeModel, setMakeModel] = useState("");
  const [color, setColor] = useState("");
  const [year, setYear] = useState("");
  const [savingVehicle, setSavingVehicle] = useState(false);

  const [pendingConsentChange, setPendingConsentChange] = useState<{
    promoConsent: boolean;
    promoOptOut: boolean;
    label: string;
  } | null>(null);
  const [savingConsent, setSavingConsent] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadCustomers = useCallback(async () => {
    const reqId = ++listReqRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
      if (consentOnly) params.set("consentOnly", "1");
      const query = params.toString();
      const res = await osFetch<{ customers: CustomerItem[] }>(
        `/api/os/customers${query ? `?${query}` : ""}`,
      );
      if (reqId !== listReqRef.current) return;
      setCustomers(res.customers);
    } catch (err) {
      if (reqId !== listReqRef.current) return;
      setCustomers([]);
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat daftar pelanggan.",
      });
    } finally {
      if (reqId === listReqRef.current) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, consentOnly]);

  const loadDetail = useCallback(async (customerId: string) => {
    const reqId = ++detailReqRef.current;
    setDetailLoading(true);
    try {
      const res = await osFetch<CustomerDetailResponse>(
        `/api/os/customers/${encodeURIComponent(customerId)}`,
      );
      if (
        reqId !== detailReqRef.current ||
        activeSelectedIdRef.current !== customerId
      ) {
        return;
      }
      setDetail(res);
    } catch (err) {
      if (
        reqId !== detailReqRef.current ||
        activeSelectedIdRef.current !== customerId
      ) {
        return;
      }
      setDetail(null);
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat detail pelanggan.",
      });
    } finally {
      if (reqId === detailReqRef.current) {
        setDetailLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  useEffect(() => {
    if (!initialCustomerId) return;
    setSelectedId(initialCustomerId);
    onClearInitialCustomer?.();
  }, [initialCustomerId, onClearInitialCustomer]);

  useEffect(() => {
    activeSelectedIdRef.current = selectedId;
    setDetail(null);
    if (selectedId) {
      void loadDetail(selectedId);
    }
  }, [selectedId, loadDetail]);

  async function handleCreateCustomer(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setBanner(null);
    setSavingCustomer(true);
    try {
      const res = await osFetch<{ customer: CustomerItem }>(
        "/api/os/customers",
        {
          method: "POST",
          body: JSON.stringify({
            fullName: fullName.trim(),
            phone: phone.trim(),
            email: email.trim() || undefined,
            notes: notes.trim() || undefined,
            promoConsent: promoOptOut ? false : promoConsent,
            promoOptOut,
          }),
        },
      );
      setFullName("");
      setPhone("");
      setEmail("");
      setNotes("");
      setPromoConsent(false);
      setPromoOptOut(false);
      setShowCreateForm(false);
      setBanner({
        kind: "success",
        text: `Pelanggan ${res.customer.full_name} berhasil disimpan.`,
      });
      await loadCustomers();
      setSelectedId(res.customer.id);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menambahkan pelanggan.",
      });
    } finally {
      setSavingCustomer(false);
    }
  }

  async function handleAddVehicle(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!detail) return;
    const mutatedId = detail.customer.id;
    setBanner(null);
    setSavingVehicle(true);
    try {
      await osFetch(
        `/api/os/customers/${encodeURIComponent(mutatedId)}/vehicles`,
        {
          method: "POST",
          body: JSON.stringify({
            plateNumber: plateNumber.trim(),
            makeModel: makeModel.trim(),
            color: color.trim() || undefined,
            year: year.trim() ? Number.parseInt(year.trim(), 10) : undefined,
          }),
        },
      );
      setPlateNumber("");
      setMakeModel("");
      setColor("");
      setYear("");
      setBanner({
        kind: "success",
        text: "Kendaraan berhasil ditambahkan.",
      });
      await Promise.all([
        activeSelectedIdRef.current === mutatedId
          ? loadDetail(mutatedId)
          : Promise.resolve(),
        loadCustomers(),
      ]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menambahkan kendaraan.",
      });
    } finally {
      setSavingVehicle(false);
    }
  }

  async function handleConfirmConsentChange() {
    if (!detail || !pendingConsentChange) return;
    const mutatedId = detail.customer.id;
    setBanner(null);
    setSavingConsent(true);
    try {
      await osFetch(
        `/api/os/customers/${encodeURIComponent(mutatedId)}/consent`,
        {
          method: "PATCH",
          body: JSON.stringify({
            promoConsent: pendingConsentChange.promoConsent,
            promoOptOut: pendingConsentChange.promoOptOut,
          }),
        },
      );
      setBanner({
        kind: "success",
        text: `Status consent diperbarui: ${pendingConsentChange.label}.`,
      });
      setPendingConsentChange(null);
      await Promise.all([
        activeSelectedIdRef.current === mutatedId
          ? loadDetail(mutatedId)
          : Promise.resolve(),
        loadCustomers(),
      ]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memperbarui status consent.",
      });
    } finally {
      setSavingConsent(false);
    }
  }

  return (
    <div className="space-y-[1.25rem]">
      {banner ? (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`rounded-[0.3125rem] border px-[1rem] py-[0.75rem] text-[0.875rem] ${
            banner.kind === "error"
              ? "border-red-400/40 bg-red-500/15 text-red-100"
              : "border-[#eaff00]/40 bg-[#eaff00]/10 text-[#f3ff9c]"
          }`}
        >
          {banner.text}
        </div>
      ) : null}

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.375rem]">
        <div className="flex flex-wrap items-center justify-between gap-[0.75rem]">
          <div>
            <h2 className="text-[1.25rem] font-semibold text-white">
              Pelanggan, Kendaraan &amp; Consent
            </h2>
            <p className="mt-[0.25rem] text-[0.875rem] text-white/65">
              Nomor telepon dan plat nomor dinormalisasi otomatis untuk mencegah
              duplikasi.
            </p>
          </div>
          <div className="flex flex-wrap gap-[0.5rem]">
            <button
              type="button"
              onClick={() => void loadCustomers()}
              className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.4375rem] text-[0.875rem] text-white/85 hover:border-[#eaff00] hover:text-[#eaff00]"
            >
              Muat Ulang
            </button>
            {canWrite ? (
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1rem] py-[0.4688rem] text-[0.875rem] font-semibold text-black hover:bg-[#f4ff5c]"
              >
                {showCreateForm ? "Tutup Form" : "+ Pelanggan Baru"}
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-[1rem] flex flex-wrap items-center gap-[0.875rem]">
          <input
            type="search"
            aria-label="Cari pelanggan"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, nomor WA, atau plat nomor..."
            className="pw-input max-w-[23.75rem]"
          />
          <label className="flex cursor-pointer items-center gap-[0.4375rem] text-[0.875rem] text-white/80">
            <input
              type="checkbox"
              checked={consentOnly}
              onChange={(e) => setConsentOnly(e.target.checked)}
              className="h-[1rem] w-[1rem] accent-[#eaff00]"
            />
            Hanya yang bersedia follow-up promo
          </label>
        </div>

        {showCreateForm && canWrite ? (
          <form
            onSubmit={handleCreateCustomer}
            className="mt-[1.25rem] grid gap-[0.875rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[1.125rem] md:grid-cols-2"
          >
            <div>
              <label
                htmlFor="cust-new-name"
                className="mb-[0.25rem] block text-[0.8125rem] text-white/75"
              >
                Nama Lengkap *
              </label>
              <input
                id="cust-new-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="pw-input"
                placeholder="Nama pemilik kendaraan"
              />
            </div>
            <div>
              <label
                htmlFor="cust-new-phone"
                className="mb-[0.25rem] block text-[0.8125rem] text-white/75"
              >
                Nomor WA / Telepon *
              </label>
              <input
                id="cust-new-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="pw-input"
                placeholder="08xx-xxxx-xxxx"
              />
            </div>
            <div>
              <label
                htmlFor="cust-new-email"
                className="mb-[0.25rem] block text-[0.8125rem] text-white/75"
              >
                Email (opsional)
              </label>
              <input
                id="cust-new-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pw-input"
                placeholder="nama@contoh.com"
              />
            </div>
            <div>
              <label
                htmlFor="cust-new-notes"
                className="mb-[0.25rem] block text-[0.8125rem] text-white/75"
              >
                Catatan
              </label>
              <input
                id="cust-new-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="pw-input"
                placeholder="Preferensi kontak atau catatan singkat"
              />
            </div>
            <div className="flex flex-wrap gap-[1.25rem] md:col-span-2">
              <label className="flex cursor-pointer items-center gap-[0.4375rem] text-[0.875rem] text-white/80">
                <input
                  type="checkbox"
                  checked={promoConsent && !promoOptOut}
                  disabled={promoOptOut}
                  onChange={(e) => setPromoConsent(e.target.checked)}
                  className="h-[1rem] w-[1rem] accent-[#eaff00]"
                />
                Consent komunikasi promo
              </label>
              <label className="flex cursor-pointer items-center gap-[0.4375rem] text-[0.875rem] text-amber-200">
                <input
                  type="checkbox"
                  checked={promoOptOut}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPromoOptOut(checked);
                    if (checked) setPromoConsent(false);
                  }}
                  className="h-[1rem] w-[1rem] accent-amber-400"
                />
                Opt-out promo (prioritas utama)
              </label>
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={savingCustomer}
                className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1.125rem] py-[0.5625rem] text-[0.875rem] font-semibold text-black hover:bg-[#f4ff5c] disabled:opacity-60"
              >
                {savingCustomer ? "Menyimpan..." : "Simpan Pelanggan"}
              </button>
            </div>
          </form>
        ) : null}
      </section>

      <div className="grid gap-[1.25rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
          <h3 className="text-[1.0312rem] font-semibold text-white">
            Daftar Pelanggan ({customers.length})
          </h3>
          {loading ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Memuat data pelanggan...
            </p>
          ) : customers.length === 0 ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Belum ada data pelanggan yang sesuai filter.
            </p>
          ) : (
            <ul className="mt-[0.875rem] space-y-[0.5rem]">
              {customers.map((cust) => {
                const isSelected = cust.id === selectedId;
                return (
                  <li key={cust.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingConsentChange(null);
                        setSelectedId(cust.id);
                      }}
                      className={`w-full cursor-pointer rounded-[0.3438rem] border p-[0.8125rem] text-left transition ${
                        isSelected
                          ? "border-[#eaff00] bg-[#eaff00]/10"
                          : "border-white/10 bg-[#18181c] hover:border-white/30"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-[0.5rem]">
                        <span className="text-[1rem] font-semibold text-white">
                          {cust.full_name}
                        </span>
                        <span className="font-mono text-[0.75rem] text-white/60">
                          {cust.vehicle_count ?? 0} mobil
                        </span>
                      </div>
                      <div className="mt-[0.2187rem] font-mono text-[0.8125rem] text-white/75">
                        {cust.phone_display}
                      </div>
                      <div className="mt-[0.375rem] flex flex-wrap gap-[0.375rem]">
                        {cust.promo_opt_out ? (
                          <span className="rounded-[0.1875rem] bg-red-500/20 px-[0.4375rem] py-[0.125rem] text-[0.75rem] font-semibold text-red-200">
                            Opt-out Promo
                          </span>
                        ) : cust.promo_consent ? (
                          <span className="rounded-[0.1875rem] bg-emerald-500/20 px-[0.4375rem] py-[0.125rem] text-[0.75rem] font-semibold text-emerald-200">
                            Consent Promo
                          </span>
                        ) : (
                          <span className="rounded-[0.1875rem] border border-white/15 px-[0.4375rem] py-[0.125rem] text-[0.75rem] text-white/60">
                            Belum Consent Promo
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
          {!selectedId ? (
            <p className="text-[0.9375rem] text-white/60">
              Pilih pelanggan di sebelah kiri untuk melihat kendaraan, status
              consent/opt-out, dan riwayat layanan.
            </p>
          ) : detailLoading || !detail ? (
            <p className="text-[0.9375rem] text-white/60">
              Memuat detail pelanggan...
            </p>
          ) : (
            <div className="space-y-[1.25rem]">
              <div>
                <h3 className="text-[1.25rem] font-semibold text-white">
                  {detail.customer.full_name}
                </h3>
                <p className="mt-[0.1875rem] font-mono text-[0.875rem] text-[#eaff00]">
                  {detail.customer.phone_display}{" "}
                  <span className="text-white/45">
                    ({detail.customer.phone_normalized})
                  </span>
                </p>
                {detail.customer.email ? (
                  <p className="mt-[0.125rem] text-[0.875rem] text-white/75">
                    {detail.customer.email}
                  </p>
                ) : null}
                {detail.customer.notes ? (
                  <p className="mt-[0.375rem] text-[0.875rem] text-white/70">
                    Catatan: {detail.customer.notes}
                  </p>
                ) : null}
              </div>

              <div className="rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.9375rem]">
                <h4 className="text-[1rem] font-semibold text-white">
                  Status Consent &amp; Opt-out Komunikasi
                </h4>
                <p className="mt-[0.25rem] text-[0.8125rem] text-white/65">
                  Status{" "}
                  <strong>
                    {detail.customer.promo_opt_out
                      ? "OPT-OUT (Memblokir draft WA promosi)"
                      : detail.customer.promo_consent
                        ? "CONSENT AKTIF (Boleh follow-up promo manual)"
                        : "BELUM ADA CONSENT PROMO"}
                  </strong>
                  {detail.customer.consent_updated_at
                    ? ` · Diperbarui ${formatWibDisplay(detail.customer.consent_updated_at)}`
                    : ""}
                </p>

                {canWrite ? (
                  <div className="mt-[0.6875rem] flex flex-wrap gap-[0.5rem]">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConsentChange({
                          promoConsent: true,
                          promoOptOut: false,
                          label: "Aktifkan Consent Promo",
                        })
                      }
                      className="cursor-pointer rounded-[0.25rem] border border-emerald-400/40 bg-emerald-500/15 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-emerald-100 hover:bg-emerald-500/25"
                    >
                      Aktifkan Consent Promo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConsentChange({
                          promoConsent: false,
                          promoOptOut: true,
                          label: "Set Opt-out Promo",
                        })
                      }
                      className="cursor-pointer rounded-[0.25rem] border border-red-400/40 bg-red-500/15 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-red-100 hover:bg-red-500/25"
                    >
                      Set Opt-out Promo
                    </button>
                  </div>
                ) : null}

                {pendingConsentChange ? (
                  <dialog
                    open
                    aria-label="Konfirmasi perubahan consent"
                    className="static mt-[0.75rem] w-full max-w-none rounded-[0.3125rem] border border-amber-400/40 bg-amber-500/15 p-[0.75rem] text-white"
                  >
                    <p className="text-[0.875rem] text-amber-100">
                      Konfirmasi perubahan status menjadi:{" "}
                      <strong>{pendingConsentChange.label}</strong>? Perubahan
                      ini dicatat dalam jejak audit.
                    </p>
                    <div className="mt-[0.625rem] flex gap-[0.5rem]">
                      <button
                        type="button"
                        disabled={savingConsent}
                        onClick={() => void handleConfirmConsentChange()}
                        className="cursor-pointer rounded-[0.25rem] bg-amber-300 px-[0.75rem] py-[0.3438rem] text-[0.8125rem] font-semibold text-black hover:bg-amber-200 disabled:opacity-60"
                      >
                        {savingConsent ? "Menyimpan..." : "Ya, Simpan"}
                      </button>
                      <button
                        type="button"
                        disabled={savingConsent}
                        onClick={() => setPendingConsentChange(null)}
                        className="cursor-pointer rounded-[0.25rem] border border-white/25 px-[0.75rem] py-[0.3438rem] text-[0.8125rem] text-white"
                      >
                        Batal
                      </button>
                    </div>
                  </dialog>
                ) : null}
              </div>

              <div>
                <h4 className="text-[1rem] font-semibold text-white">
                  Kendaraan Terdaftar ({detail.vehicles.length})
                </h4>
                {detail.vehicles.length === 0 ? (
                  <p className="mt-[0.375rem] text-[0.875rem] text-white/60">
                    Belum ada kendaraan terdaftar.
                  </p>
                ) : (
                  <ul className="mt-[0.5rem] space-y-[0.4375rem]">
                    {detail.vehicles.map((veh) => (
                      <li
                        key={veh.id}
                        className="rounded-[0.3125rem] border border-white/10 bg-[#18181c] px-[0.8125rem] py-[0.625rem]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-[0.375rem]">
                          <span className="font-mono text-[0.875rem] font-semibold text-[#eaff00]">
                            {veh.plate_number}
                          </span>
                          <span className="text-[0.8125rem] text-white/65">
                            {veh.year ? `${veh.year} · ` : ""}
                            {veh.color || "Warna belum dicatat"}
                          </span>
                        </div>
                        <div className="mt-[0.1563rem] text-[0.875rem] text-white">
                          {veh.make_model}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {canWrite ? (
                  <form
                    onSubmit={handleAddVehicle}
                    className="mt-[0.75rem] grid gap-[0.625rem] rounded-[0.3125rem] border border-white/10 bg-[#18181c] p-[0.8125rem] sm:grid-cols-2"
                  >
                    <input
                      type="text"
                      required
                      aria-label="Nomor polisi kendaraan baru"
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value)}
                      placeholder="Plat nomor (AG 1234 XY)"
                      className="pw-input"
                    />
                    <input
                      type="text"
                      required
                      aria-label="Merek dan model kendaraan baru"
                      value={makeModel}
                      onChange={(e) => setMakeModel(e.target.value)}
                      placeholder="Merek & model (Innova Zenix)"
                      className="pw-input"
                    />
                    <input
                      type="text"
                      aria-label="Warna kendaraan baru"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      placeholder="Warna (opsional)"
                      className="pw-input"
                    />
                    <input
                      type="number"
                      aria-label="Tahun kendaraan baru"
                      min={1900}
                      max={2100}
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      placeholder="Tahun (opsional)"
                      className="pw-input"
                    />
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={savingVehicle}
                        className="cursor-pointer rounded-[0.25rem] bg-white/15 px-[0.875rem] py-[0.4375rem] text-[0.8125rem] font-semibold text-white hover:bg-[#eaff00] hover:text-black disabled:opacity-60"
                      >
                        {savingVehicle ? "Menyimpan..." : "+ Tambah Kendaraan"}
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>

              <div>
                <h4 className="text-[1rem] font-semibold text-white">
                  Riwayat Booking &amp; Layanan ({detail.bookings.length})
                </h4>
                {detail.bookings.length === 0 ? (
                  <p className="mt-[0.375rem] text-[0.875rem] text-white/60">
                    Belum ada riwayat booking untuk pelanggan ini.
                  </p>
                ) : (
                  <ul className="mt-[0.5rem] space-y-[0.4375rem]">
                    {detail.bookings.map((bk) => (
                      <li
                        key={bk.id}
                        className="rounded-[0.3125rem] border border-white/10 bg-[#18181c] px-[0.8125rem] py-[0.625rem]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-[0.375rem]">
                          <span className="font-mono text-[0.8125rem] text-[#eaff00]">
                            {bk.reference_code}
                          </span>
                          <span className="rounded-[0.1875rem] border border-white/15 px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] text-white/80 uppercase">
                            {BOOKING_STATUS_LABEL[bk.status]}
                          </span>
                        </div>
                        <div className="mt-[0.2187rem] text-[0.875rem] font-medium text-white">
                          {bk.service_name}
                          {bk.plate_number ? ` · ${bk.plate_number}` : ""}
                        </div>
                        <div className="mt-[0.125rem] text-[0.8125rem] text-white/65">
                          {formatWibDisplay(
                            bk.confirmed_start_at || bk.preferred_start_at,
                          )}
                          {bk.estimated_end_at
                            ? ` → ${formatWibDisplay(bk.estimated_end_at)}`
                            : ""}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
