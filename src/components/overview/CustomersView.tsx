import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Banner, type BannerMessage } from "./Banner";
import { ContactHistory, FollowupList } from "./Followups";
import { Icon } from "./Icon";
import {
  type CustomerDetailResponse,
  type CustomerItem,
  OsApiError,
  formatWibDisplay,
  osFetch,
} from "./api-client";
import { statuses } from "./bookings";

interface Props {
  permissions: string[];
  search: string;
  initialCustomerId: string | null;
  onClearInitialCustomer: () => void;
  refreshKey: number;
}

export function CustomersView({
  permissions,
  search,
  initialCustomerId,
  onClearInitialCustomer,
  refreshKey,
}: Props) {
  const canWrite = permissions.includes("customers:write");

  const listReqRef = useRef(0);
  const refreshedRef = useRef(refreshKey);
  const detailReqRef = useRef(0);
  const activeSelectedIdRef = useRef<string | null>(null);

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [tab, setTab] = useState<"list" | "followup">("list");
  const [consentOnly, setConsentOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialCustomerId || null,
  );
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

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
        kind: "err",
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
        kind: "err",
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
    if (refreshedRef.current === refreshKey) return;
    refreshedRef.current = refreshKey;
    void loadCustomers();
  }, [refreshKey, loadCustomers]);

  useEffect(() => {
    if (!initialCustomerId) return;
    setTab("list");
    setSelectedId(initialCustomerId);
    onClearInitialCustomer?.();
  }, [initialCustomerId, onClearInitialCustomer]);

  useEffect(() => {
    activeSelectedIdRef.current = selectedId;
    setDetail(null);
    setPendingConsentChange(null);
    // A half-typed vehicle belongs to the customer that was open.
    setPlateNumber("");
    setMakeModel("");
    setColor("");
    setYear("");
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
        kind: "ok",
        text: `Pelanggan ${res.customer.full_name} berhasil disimpan.`,
      });
      await loadCustomers();
      setSelectedId(res.customer.id);
    } catch (err) {
      setBanner({
        kind: "err",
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
      if (activeSelectedIdRef.current === mutatedId) {
        setPlateNumber("");
        setMakeModel("");
        setColor("");
        setYear("");
      }
      setBanner({
        kind: "ok",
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
        kind: "err",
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
        kind: "ok",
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
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memperbarui status consent.",
      });
    } finally {
      setSavingConsent(false);
    }
  }

  function selectCustomer(customerId: string) {
    setPendingConsentChange(null);
    setSelectedId(customerId);
  }

  return (
    <div className="ov-module">
      <div className="heading">
        <h1>Pelanggan &amp; Mobil</h1>
        <div className="ov-pills">
          <button
            type="button"
            className="ov-pill"
            aria-pressed={tab === "list"}
            onClick={() => setTab("list")}
          >
            Semua Pelanggan
          </button>
          <button
            type="button"
            className="ov-pill"
            aria-pressed={tab === "followup"}
            onClick={() => setTab("followup")}
          >
            Perlu Dihubungi
          </button>
        </div>
        {canWrite && (
          <button
            className="primary"
            type="button"
            aria-expanded={showCreateForm}
            onClick={() => {
              setTab("list");
              setShowCreateForm((v) => !v);
            }}
          >
            <Icon name={showCreateForm ? "close" : "plus"} size={18} />
            {showCreateForm ? "Tutup Form" : "Pelanggan Baru"}
          </button>
        )}
      </div>

      <Banner message={banner} onClose={() => setBanner(null)} />

      {tab === "followup" ? (
        <FollowupList
          canWrite={canWrite}
          onSelectCustomer={(customerId) => {
            selectCustomer(customerId);
            setTab("list");
          }}
        />
      ) : (
        <>
          {showCreateForm && canWrite && (
            <section className="ov-panel">
              <header>
                <h2>Pelanggan Baru</h2>
              </header>
              <div className="surface ov-form-surface">
                <p className="ov-hint">
                  Nomor telepon dan plat nomor dinormalisasi otomatis untuk
                  mencegah duplikasi.
                </p>
                <form className="ov-form-grid" onSubmit={handleCreateCustomer}>
                  <label className="ov-field">
                    <span>Nama Lengkap *</span>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nama pemilik kendaraan"
                    />
                  </label>
                  <label className="ov-field">
                    <span>Nomor WA / Telepon *</span>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="08xx-xxxx-xxxx"
                    />
                  </label>
                  <label className="ov-field">
                    <span>Email (opsional)</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <label className="ov-field">
                    <span>Catatan</span>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Preferensi kontak atau catatan singkat"
                    />
                  </label>
                  <label className="ov-check-row">
                    <input
                      type="checkbox"
                      checked={promoConsent && !promoOptOut}
                      disabled={promoOptOut}
                      onChange={(e) => setPromoConsent(e.target.checked)}
                    />
                    <span>Consent komunikasi promo</span>
                  </label>
                  <label className="ov-check-row">
                    <input
                      type="checkbox"
                      checked={promoOptOut}
                      onChange={(e) => {
                        setPromoOptOut(e.target.checked);
                        if (e.target.checked) setPromoConsent(false);
                      }}
                    />
                    <span>Opt-out promo (prioritas utama)</span>
                  </label>
                  <div className="ov-actions ov-span-2">
                    <button
                      className="primary"
                      type="submit"
                      disabled={savingCustomer}
                    >
                      {savingCustomer ? "Menyimpan..." : "Simpan Pelanggan"}
                    </button>
                  </div>
                </form>
              </div>
            </section>
          )}

          <div className="ov-split">
            <section className="ov-list-pane">
              <header>
                <h2>Daftar Pelanggan ({customers.length})</h2>
                <button
                  className="ov-btn ov-btn-sm"
                  type="button"
                  onClick={() => void loadCustomers()}
                >
                  Muat Ulang
                </button>
              </header>
              <div className="surface ov-list-surface">
                <label className="ov-check-row ov-filter-row">
                  <input
                    type="checkbox"
                    checked={consentOnly}
                    onChange={(e) => setConsentOnly(e.target.checked)}
                  />
                  <span>Hanya yang bersedia follow-up promo</span>
                </label>
                {loading && customers.length === 0 ? (
                  <p className="empty">Memuat data pelanggan...</p>
                ) : customers.length === 0 ? (
                  <p className="empty">
                    Belum ada data pelanggan yang sesuai filter.
                  </p>
                ) : (
                  <ul className="ov-cards">
                    {customers.map((cust) => (
                      <li key={cust.id}>
                        <button
                          type="button"
                          className={`ov-card${cust.id === selectedId ? " is-active" : ""}`}
                          aria-pressed={cust.id === selectedId}
                          onClick={() => selectCustomer(cust.id)}
                        >
                          <strong className="ov-card-title">
                            {cust.full_name}
                          </strong>
                          <div className="ov-card-meta">
                            <span>{cust.phone_display}</span>
                            <span>{cust.vehicle_count ?? 0} mobil</span>
                          </div>
                          <div className="ov-card-chips">
                            <span
                              className={`ov-chip${cust.promo_consent && !cust.promo_opt_out ? " ok" : ""}`}
                            >
                              {cust.promo_opt_out
                                ? "Opt-out Promo"
                                : cust.promo_consent
                                  ? "Consent Promo"
                                  : "Belum Consent Promo"}
                            </span>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="ov-detail-pane">
              <header>
                <h2>Detail Pelanggan</h2>
              </header>
              <div className="surface ov-detail-surface">
                {!selectedId ? (
                  <p className="empty">
                    Pilih pelanggan pada daftar untuk melihat kendaraan, status
                    consent, dan riwayat layanan.
                  </p>
                ) : detailLoading ? (
                  <p className="empty">Memuat detail pelanggan...</p>
                ) : !detail ? (
                  <p className="empty">Detail pelanggan tidak dapat dimuat.</p>
                ) : (
                  <div className="ov-detail-body">
                    <div className="ov-detail-head">
                      <div>
                        <span className="ov-mono">
                          {detail.customer.phone_display}
                        </span>
                        <h3>{detail.customer.full_name}</h3>
                      </div>
                    </div>
                    <div className="ov-meta-grid">
                      <div>
                        <small>Nomor ternormalisasi</small>
                        <strong>{detail.customer.phone_normalized}</strong>
                      </div>
                      <div>
                        <small>Email</small>
                        <strong>{detail.customer.email || "Belum ada"}</strong>
                      </div>
                      {detail.customer.notes && (
                        <div className="ov-span-2">
                          <small>Catatan</small>
                          <strong>{detail.customer.notes}</strong>
                        </div>
                      )}
                    </div>

                    <div className="ov-block">
                      <h4>Consent &amp; Opt-out Promo</h4>
                      <p>
                        Status{" "}
                        <strong>
                          {detail.customer.promo_opt_out
                            ? "OPT-OUT (memblokir draft WA promosi)"
                            : detail.customer.promo_consent
                              ? "CONSENT AKTIF (boleh follow-up promo manual)"
                              : "BELUM ADA CONSENT PROMO"}
                        </strong>
                        {detail.customer.consent_updated_at
                          ? ` · Diperbarui ${formatWibDisplay(detail.customer.consent_updated_at)}`
                          : ""}
                      </p>
                      {canWrite && !pendingConsentChange && (
                        <div className="ov-actions">
                          <button
                            className="ov-btn ov-btn-sm"
                            type="button"
                            onClick={() =>
                              setPendingConsentChange({
                                promoConsent: true,
                                promoOptOut: false,
                                label: "Aktifkan Consent Promo",
                              })
                            }
                          >
                            Aktifkan Consent Promo
                          </button>
                          <button
                            className="ov-btn ov-btn-sm ov-btn-danger"
                            type="button"
                            onClick={() =>
                              setPendingConsentChange({
                                promoConsent: false,
                                promoOptOut: true,
                                label: "Set Opt-out Promo",
                              })
                            }
                          >
                            Set Opt-out Promo
                          </button>
                        </div>
                      )}
                      {pendingConsentChange && (
                        <div className="ov-danger-box">
                          <span>
                            Konfirmasi perubahan status menjadi:{" "}
                            <strong>{pendingConsentChange.label}</strong>?
                            Perubahan ini dicatat dalam jejak audit.
                          </span>
                          <div className="ov-actions">
                            <button
                              className="primary"
                              type="button"
                              disabled={savingConsent}
                              onClick={() => void handleConfirmConsentChange()}
                            >
                              {savingConsent ? "Menyimpan..." : "Ya, Simpan"}
                            </button>
                            <button
                              className="ov-btn"
                              type="button"
                              disabled={savingConsent}
                              onClick={() => setPendingConsentChange(null)}
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="ov-block">
                      <h4>Kendaraan Terdaftar ({detail.vehicles.length})</h4>
                      {detail.vehicles.length === 0 ? (
                        <p>Belum ada kendaraan terdaftar.</p>
                      ) : (
                        <ul className="ov-readonly-lines">
                          {detail.vehicles.map((veh) => (
                            <li key={veh.id}>
                              <div>
                                <strong>{veh.plate_number}</strong>
                                <br />
                                <small>{veh.make_model}</small>
                              </div>
                              <small>
                                {veh.year ? `${veh.year} · ` : ""}
                                {veh.color || "Warna belum dicatat"}
                              </small>
                            </li>
                          ))}
                        </ul>
                      )}
                      {canWrite && (
                        <form
                          className="ov-form-grid"
                          onSubmit={handleAddVehicle}
                        >
                          <label className="ov-field">
                            <span>Plat Nomor *</span>
                            <input
                              type="text"
                              required
                              value={plateNumber}
                              onChange={(e) => setPlateNumber(e.target.value)}
                              placeholder="AG 1234 XY"
                            />
                          </label>
                          <label className="ov-field">
                            <span>Merek &amp; Model *</span>
                            <input
                              type="text"
                              required
                              value={makeModel}
                              onChange={(e) => setMakeModel(e.target.value)}
                              placeholder="Innova Zenix"
                            />
                          </label>
                          <label className="ov-field">
                            <span>Warna (opsional)</span>
                            <input
                              type="text"
                              value={color}
                              onChange={(e) => setColor(e.target.value)}
                            />
                          </label>
                          <label className="ov-field">
                            <span>Tahun (opsional)</span>
                            <input
                              type="number"
                              min={1900}
                              max={2100}
                              value={year}
                              onChange={(e) => setYear(e.target.value)}
                            />
                          </label>
                          <div className="ov-actions ov-span-2">
                            <button
                              className="ov-btn"
                              type="submit"
                              disabled={savingVehicle}
                            >
                              {savingVehicle
                                ? "Menyimpan..."
                                : "Tambah Kendaraan"}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>

                    <ContactHistory
                      key={detail.customer.id}
                      customerId={detail.customer.id}
                    />

                    <div className="ov-block">
                      <h4>Riwayat Booking ({detail.bookings.length})</h4>
                      {detail.bookings.length === 0 ? (
                        <p>Belum ada riwayat booking untuk pelanggan ini.</p>
                      ) : (
                        <ul className="ov-readonly-lines">
                          {detail.bookings.map((bk) => (
                            <li key={bk.id}>
                              <div>
                                <strong>
                                  {bk.service_name}
                                  {bk.plate_number
                                    ? ` · ${bk.plate_number}`
                                    : ""}
                                </strong>
                                <br />
                                <small>
                                  {bk.reference_code} ·{" "}
                                  {formatWibDisplay(
                                    bk.confirmed_start_at ||
                                      bk.preferred_start_at,
                                  )}
                                  {bk.estimated_end_at
                                    ? ` → ${formatWibDisplay(bk.estimated_end_at)}`
                                    : ""}
                                </small>
                              </div>
                              <span className={`status ${bk.status}`}>
                                <i />
                                {statuses[bk.status]}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
