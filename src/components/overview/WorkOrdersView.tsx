import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { WO_STATUS_LABELS, isWorkOrderOverdue } from "./analytics";
import {
  type BookingItem,
  type CustomerItem,
  OsApiError,
  type QcChecklistItem,
  type ServiceItem,
  type VehicleItem,
  type WorkOrderDetailResponse,
  type WorkOrderItem,
  type WorkOrderStatus,
  canSaveQc,
  formatIdr,
  formatWibDisplay,
  generateIdempotencyKey,
  osFetch,
} from "./api-client";
import {
  ARRIVAL_CONDITION_FIELDS,
  ARRIVAL_CONDITION_MAX_LENGTH,
  EMPTY_ARRIVAL_CONDITION,
  arrivalConditionNotSavedMessage,
} from "./arrival-condition";
import { isWorkOrderFormDirty, workOrderFormFrom } from "./detail-forms";
import { logisticsLabels } from "./logistics";

interface Props {
  workOrders: WorkOrderItem[];
  /** Every confirmed booking, not only those in the chosen period. */
  confirmedBookings: BookingItem[];
  services: ServiceItem[];
  permissions: string[];
  search: string;
  initialWoId: string | null;
  initialCheckInBookingId: string | null;
  onClearInitialCheckIn: () => void;
  onOpenInvoice: (invoiceId: string) => void;
  onRefreshAll: () => void;
}

/** The server refuses a longer checklist. */
const QC_MAX_ITEMS = 40;

type StatusFilter = "all" | "overdue" | WorkOrderStatus;

const STATUS_FILTERS: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "Semua" },
  { id: "overdue", label: "Terlambat" },
  { id: "checked_in", label: "Check-in" },
  { id: "in_progress", label: "Dikerjakan" },
  { id: "qc", label: "Tahap QC" },
  { id: "ready", label: "Siap Ambil" },
  { id: "handed_over", label: "Serah Terima" },
  { id: "cancelled", label: "Dibatalkan" },
];

export function WorkOrdersView({
  workOrders,
  confirmedBookings,
  services,
  permissions,
  search,
  initialWoId,
  initialCheckInBookingId,
  onClearInitialCheckIn,
  onOpenInvoice,
  onRefreshAll,
}: Props) {
  const canCheckIn = permissions.includes("work_orders:checkin");
  const canProgress = permissions.includes("work_orders:progress");
  const canHandover = permissions.includes("work_orders:handover");
  const canViewFinance = permissions.includes("invoices:read");
  const hasCustomers = permissions.includes("customers:read");

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(
    initialWoId || workOrders[0]?.id || null,
  );
  const [detail, setDetail] = useState<WorkOrderDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const detailReqRef = useRef(0);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const [banner, setBanner] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  // Check-in panel state
  const [showCheckIn, setShowCheckIn] = useState(
    Boolean(initialCheckInBookingId && canCheckIn),
  );
  const [checkInMode, setCheckInMode] = useState<"booking" | "walk_in">(
    "booking",
  );
  const [ciBookingId, setCiBookingId] = useState(initialCheckInBookingId || "");
  const [ciCustomerId, setCiCustomerId] = useState("");
  const [ciVehicleId, setCiVehicleId] = useState("");
  const [ciServiceId, setCiServiceId] = useState(services[0]?.id || "");
  const [ciSummary, setCiSummary] = useState("");
  const [ciIdempotencyKey, setCiIdempotencyKey] = useState(() =>
    generateIdempotencyKey("ci"),
  );
  const [ciArrival, setCiArrival] = useState(EMPTY_ARRIVAL_CONDITION);
  const [submittingCheckIn, setSubmittingCheckIn] = useState(false);

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);

  // Approval state
  const [approvedByName, setApprovedByName] = useState("");
  const [approvalNote, setApprovalNote] = useState("");
  const [editingApproval, setEditingApproval] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [confirmCancelWoId, setConfirmCancelWoId] = useState<string | null>(
    null,
  );

  // QC checklist draft state
  const [qcItems, setQcItems] = useState<QcChecklistItem[]>([]);
  const [qcNotes, setQcNotes] = useState("");
  const [qcNewItem, setQcNewItem] = useState("");

  // Handover state
  const [receiverName, setReceiverName] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");

  useEffect(() => {
    if (initialWoId) setSelectedId(initialWoId);
  }, [initialWoId]);

  useEffect(() => {
    if (initialCheckInBookingId && canCheckIn) {
      setShowCheckIn(true);
      setCheckInMode("booking");
      setCiBookingId(initialCheckInBookingId);
      setCiIdempotencyKey(generateIdempotencyKey("ci"));
    }
  }, [initialCheckInBookingId, canCheckIn]);

  useEffect(() => {
    if (!hasCustomers) return;
    let active = true;
    Promise.all([
      osFetch<{ customers: CustomerItem[] }>("/api/os/customers"),
      osFetch<{ vehicles: VehicleItem[] }>("/api/os/vehicles"),
    ])
      .then(([cRes, vRes]) => {
        if (!active) return;
        setCustomers(cRes.customers);
        setVehicles(vRes.vehicles);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hasCustomers]);

  const openIdRef = useRef<string | null>(null);
  openIdRef.current = detail?.workOrder.id ?? null;
  const loadingIdRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  dirtyRef.current =
    detail !== null &&
    (editingApproval ||
      qcNewItem.trim() !== "" ||
      isWorkOrderFormDirty(detail, {
        qcItems,
        qcNotes,
        approvedByName,
        approvalNote,
        receiverName,
        handoverNotes,
      }));

  /** A background load refreshes the open job but never typed input. */
  const loadDetail = useCallback(async (woId: string, background = false) => {
    if (selectedIdRef.current !== woId) return;
    // The full load already on its way brings the same fresh answer.
    if (background && loadingIdRef.current === woId) return;
    loadingIdRef.current = background ? null : woId;
    const reqId = ++detailReqRef.current;
    if (!background) {
      setLoadingDetail(true);
      setConfirmCancelWoId(null);
    }
    try {
      const res = await osFetch<WorkOrderDetailResponse>(
        `/api/os/work-orders/${encodeURIComponent(woId)}`,
        { cache: "no-store" },
      );
      if (reqId !== detailReqRef.current) return;
      if (background && dirtyRef.current) return;
      setDetail(res);
      const form = workOrderFormFrom(res);
      setQcItems(form.qcItems);
      setQcNotes(form.qcNotes);
      setQcNewItem("");
      setApprovedByName(form.approvedByName);
      setApprovalNote(form.approvalNote);
      setEditingApproval(false);
      setReceiverName(form.receiverName);
      setHandoverNotes(form.handoverNotes);
    } catch (err) {
      if (reqId !== detailReqRef.current) return;
      if (!(background && dirtyRef.current)) setDetail(null);
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat detail Work Order.",
      });
    } finally {
      if (reqId === detailReqRef.current) {
        loadingIdRef.current = null;
        setLoadingDetail(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!selectedId && workOrders.length > 0) {
      setSelectedId(workOrders[0].id);
      return;
    }
    if (selectedId) {
      void loadDetail(selectedId, openIdRef.current === selectedId);
    } else {
      detailReqRef.current += 1;
      setDetail(null);
      setLoadingDetail(false);
      setConfirmCancelWoId(null);
    }
  }, [selectedId, workOrders, loadDetail]);

  const canEditApproval =
    canCheckIn &&
    detail !== null &&
    detail.workOrder.status !== "cancelled" &&
    detail.workOrder.status !== "handed_over";
  const selectedBookingObj = confirmedBookings.find(
    (b) => b.id === ciBookingId,
  );
  const filteredVehicles = ciCustomerId
    ? vehicles.filter((v) => v.customer_id === ciCustomerId)
    : vehicles;

  async function handleCheckInSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setBanner(null);
    setSubmittingCheckIn(true);
    try {
      const body =
        checkInMode === "booking"
          ? {
              bookingId: ciBookingId,
              customerId:
                selectedBookingObj?.customer_id || ciCustomerId || undefined,
              vehicleId:
                selectedBookingObj?.vehicle_id || ciVehicleId || undefined,
              idempotencyKey: ciIdempotencyKey,
            }
          : {
              customerId: ciCustomerId,
              vehicleId: ciVehicleId,
              serviceId: ciServiceId || undefined,
              serviceSummary: ciSummary.trim() || undefined,
              idempotencyKey: ciIdempotencyKey,
            };
      const res = await osFetch<{
        workOrder: WorkOrderItem;
        draftInvoice: { id: string } | null;
        created: boolean;
        arrivalConditionSaved?: boolean;
      }>("/api/os/work-orders/check-in", {
        method: "POST",
        body: JSON.stringify({ ...body, arrivalCondition: ciArrival }),
      });
      if (res.arrivalConditionSaved === false) {
        // Keep the form open so the typed text is not lost.
        setBanner({
          kind: "err",
          text: arrivalConditionNotSavedMessage(res.workOrder.wo_number),
        });
        onClearInitialCheckIn();
        setSelectedId(res.workOrder.id);
        onRefreshAll();
        return;
      }
      setShowCheckIn(false);
      setCiArrival(EMPTY_ARRIVAL_CONDITION);
      setCiBookingId("");
      setCiSummary("");
      setCiIdempotencyKey(generateIdempotencyKey("ci"));
      onClearInitialCheckIn();
      setBanner({
        kind: "ok",
        text: res.created
          ? `Check-in berhasil: ${res.workOrder.wo_number} & Draft Invoice otomatis dibuat.`
          : `Work Order ${res.workOrder.wo_number} sudah ada (idempoten, tanpa duplikat).`,
      });
      setSelectedId(res.workOrder.id);
      onRefreshAll();
      await loadDetail(res.workOrder.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal melakukan check-in Work Order.",
      });
    } finally {
      setSubmittingCheckIn(false);
    }
  }

  async function handleApproveJob(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    setBanner(null);
    setSavingAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/approve`,
        {
          method: "POST",
          body: JSON.stringify({
            approvedByName: approvedByName.trim(),
            note: approvalNote.trim() || undefined,
          }),
        },
      );
      setBanner({
        kind: "ok",
        text: `Persetujuan pekerjaan dicatat untuk ${detail.workOrder.wo_number}.`,
      });
      onRefreshAll();
      await loadDetail(detail.workOrder.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mencatat persetujuan pekerjaan.",
      });
    } finally {
      setSavingAction(false);
    }
  }

  async function handleStatusChange(
    nextStatus: "in_progress" | "qc" | "ready" | "cancelled",
    expectedWoId?: string,
  ) {
    if (!detail) return;
    if (expectedWoId && detail.workOrder.id !== expectedWoId) return;
    const targetWo = detail.workOrder;
    setBanner(null);
    setSavingAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(targetWo.id)}/status`,
        {
          method: "POST",
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      setBanner({
        kind: "ok",
        text: `Status ${targetWo.wo_number} diperbarui ke ${WO_STATUS_LABELS[nextStatus]}.`,
      });
      onRefreshAll();
      await loadDetail(targetWo.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memperbarui status Work Order.",
      });
    } finally {
      setSavingAction(false);
    }
  }

  function addQcItem() {
    const item = qcNewItem.trim();
    if (item.length < 2) return;
    setQcItems([...qcItems, { item, passed: false, note: "" }]);
    setQcNewItem("");
  }

  async function handleSaveQc(passed: boolean) {
    if (!detail) return;
    setBanner(null);
    setSavingAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/qc`,
        {
          method: "POST",
          body: JSON.stringify({
            passed,
            checklist: qcItems,
            notes: qcNotes.trim() || undefined,
          }),
        },
      );
      setBanner({
        kind: "ok",
        text: passed
          ? `QC ${detail.workOrder.wo_number} dinyatakan LULUS. Invoice siap difinalisasi.`
          : `Checklist QC ${detail.workOrder.wo_number} disimpan (belum lulus).`,
      });
      onRefreshAll();
      await loadDetail(detail.workOrder.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError ? err.message : "Gagal menyimpan hasil QC.",
      });
    } finally {
      setSavingAction(false);
    }
  }

  async function handleHandover(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    setBanner(null);
    setSavingAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/handover`,
        {
          method: "POST",
          body: JSON.stringify({
            receiverName: receiverName.trim(),
            notes: handoverNotes.trim() || undefined,
          }),
        },
      );
      setBanner({
        kind: "ok",
        text: `Serah terima kendaraan ${detail.workOrder.wo_number} berhasil dicatat.`,
      });
      onRefreshAll();
      await loadDetail(detail.workOrder.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mencatat serah terima kendaraan.",
      });
    } finally {
      setSavingAction(false);
    }
  }

  const term = search.trim().toLowerCase();
  const visibleWorkOrders = workOrders.filter((wo) => {
    if (statusFilter === "overdue") {
      if (!isWorkOrderOverdue(wo, Date.now())) return false;
    } else if (statusFilter !== "all" && wo.status !== statusFilter) {
      return false;
    }
    if (!term) return true;
    return [
      wo.wo_number,
      wo.service_summary,
      wo.plate_number || "",
      wo.make_model || "",
      wo.customer_name || "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });

  return (
    <div className="ov-module">
      <div className="heading">
        <h1>Work Order Workshop</h1>
        <div className="ov-pills">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className="ov-pill"
              aria-pressed={statusFilter === f.id}
              onClick={() => setStatusFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        {canCheckIn && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              setShowCheckIn((v) => !v);
              setCiArrival(EMPTY_ARRIVAL_CONDITION);
              setCiIdempotencyKey(generateIdempotencyKey("ci"));
            }}
          >
            <Icon name="plus" size={18} />
            {showCheckIn ? "Tutup Check-in" : "Check-in WO"}
          </button>
        )}
      </div>

      {banner && (
        <div
          role={banner.kind === "err" ? "alert" : "status"}
          className={`ov-banner ov-banner-${banner.kind}`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            aria-label="Tutup pesan"
            onClick={() => setBanner(null)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {showCheckIn && canCheckIn && (
        <section className="ov-panel">
          <header>
            <h2>Check-in Kendaraan &amp; Buat Work Order</h2>
            <div className="segments">
              <button
                type="button"
                aria-pressed={checkInMode === "booking"}
                onClick={() => setCheckInMode("booking")}
              >
                Dari Booking ({confirmedBookings.length})
              </button>
              <button
                type="button"
                aria-pressed={checkInMode === "walk_in"}
                onClick={() => setCheckInMode("walk_in")}
              >
                Walk-in Langsung
              </button>
            </div>
          </header>
          <div className="surface ov-form-surface">
            <p className="ov-hint">
              Check-in bersifat idempoten: membuat tepat 1 Work Order dengan
              checklist QC sesuai layanan dan 1 Draft Invoice secara atomik.
            </p>
            <form onSubmit={handleCheckInSubmit} className="ov-form-grid">
              {checkInMode === "booking" ? (
                <>
                  <label className="ov-field ov-span-2">
                    <span>Booking Terkonfirmasi *</span>
                    <select
                      required
                      value={ciBookingId}
                      onChange={(e) => {
                        setCiBookingId(e.target.value);
                        setCiIdempotencyKey(generateIdempotencyKey("ci"));
                      }}
                    >
                      <option value="">Pilih booking terkonfirmasi...</option>
                      {confirmedBookings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.reference_code} ·{" "}
                          {b.customer_name || b.guest_name || "Tamu"} ·{" "}
                          {b.service_name}
                          {b.plate_number ? ` (${b.plate_number})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedBookingObj &&
                    (!selectedBookingObj.customer_id ||
                      !selectedBookingObj.vehicle_id) && (
                      <>
                        <label className="ov-field">
                          <span>Tautkan Pelanggan *</span>
                          <select
                            required
                            value={ciCustomerId}
                            onChange={(e) => {
                              setCiCustomerId(e.target.value);
                              setCiVehicleId("");
                            }}
                          >
                            <option value="">Pilih pelanggan...</option>
                            {customers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.full_name} ({c.phone_display})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="ov-field">
                          <span>Tautkan Kendaraan *</span>
                          <select
                            required
                            value={ciVehicleId}
                            onChange={(e) => setCiVehicleId(e.target.value)}
                          >
                            <option value="">Pilih kendaraan...</option>
                            {filteredVehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.plate_number} — {v.make_model}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                </>
              ) : (
                <>
                  <label className="ov-field">
                    <span>Pelanggan *</span>
                    <select
                      required
                      value={ciCustomerId}
                      onChange={(e) => {
                        setCiCustomerId(e.target.value);
                        setCiVehicleId("");
                      }}
                    >
                      <option value="">Pilih pelanggan...</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name} ({c.phone_display})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ov-field">
                    <span>Kendaraan *</span>
                    <select
                      required
                      value={ciVehicleId}
                      onChange={(e) => setCiVehicleId(e.target.value)}
                    >
                      <option value="">Pilih kendaraan...</option>
                      {filteredVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plate_number} — {v.make_model}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ov-field ov-span-2">
                    <span>Layanan</span>
                    <select
                      value={ciServiceId}
                      onChange={(e) => setCiServiceId(e.target.value)}
                    >
                      <option value="">Kustom / Tanpa Katalog</option>
                      {services.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name} ({formatIdr(svc.estimated_price_idr)})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ov-field ov-span-2">
                    <span>
                      Ringkasan Pekerjaan{" "}
                      {ciServiceId
                        ? "(opsional)"
                        : "* — harga diisi di invoice"}
                    </span>
                    <input
                      type="text"
                      required={!ciServiceId}
                      minLength={2}
                      maxLength={200}
                      value={ciSummary}
                      onChange={(e) => setCiSummary(e.target.value)}
                      placeholder="Mis. Poles lampu depan"
                    />
                  </label>
                </>
              )}

              {ARRIVAL_CONDITION_FIELDS.map(({ key, label, placeholder }) => (
                <label key={key} className="ov-field ov-span-2">
                  <span>{label} (opsional)</span>
                  <textarea
                    className="ov-input"
                    rows={2}
                    maxLength={ARRIVAL_CONDITION_MAX_LENGTH}
                    value={ciArrival[key]}
                    onChange={(e) =>
                      setCiArrival((current) => ({
                        ...current,
                        [key]: e.target.value,
                      }))
                    }
                    placeholder={placeholder}
                  />
                </label>
              ))}

              <div className="ov-actions ov-span-2">
                <button
                  type="submit"
                  className="primary"
                  disabled={submittingCheckIn}
                >
                  <Icon name="check" size={18} />
                  {submittingCheckIn
                    ? "Memproses Check-in..."
                    : "Proses Check-in & Buat WO"}
                </button>
                <button
                  type="button"
                  className="ov-btn"
                  onClick={() => {
                    setShowCheckIn(false);
                    setCiArrival(EMPTY_ARRIVAL_CONDITION);
                    onClearInitialCheckIn();
                  }}
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      <div className="ov-split">
        <section className="ov-list-pane">
          <header>
            <h2>Daftar Work Order ({visibleWorkOrders.length})</h2>
          </header>
          <div className="surface ov-list-surface">
            {visibleWorkOrders.length === 0 ? (
              <p className="empty">Belum ada Work Order sesuai filter.</p>
            ) : (
              <ul className="ov-cards">
                {visibleWorkOrders.map((wo) => (
                  <li key={wo.id}>
                    <button
                      type="button"
                      className={`ov-card ${wo.id === selectedId ? "is-active" : ""}`}
                      onClick={() => setSelectedId(wo.id)}
                    >
                      <div className="ov-card-top">
                        <span className="ov-mono">{wo.wo_number}</span>
                        <span className={`status st-wo-${wo.status}`}>
                          <i />
                          {WO_STATUS_LABELS[wo.status]}
                        </span>
                      </div>
                      <strong className="ov-card-title">
                        {wo.service_summary}
                      </strong>
                      <div className="ov-card-meta">
                        <span>
                          {wo.plate_number || "—"}
                          {wo.make_model ? ` · ${wo.make_model}` : ""}
                        </span>
                        {hasCustomers && wo.customer_name && (
                          <span>{wo.customer_name}</span>
                        )}
                      </div>
                      <div className="ov-card-chips">
                        <span
                          className={`ov-chip ${wo.job_approved ? "ok" : ""}`}
                        >
                          {wo.job_approved ? "Disetujui" : "Belum Disetujui"}
                        </span>
                        <span className={`ov-chip ${wo.qc_passed ? "ok" : ""}`}>
                          {wo.qc_passed ? "QC Lulus" : "Belum QC"}
                        </span>
                        {logisticsLabels(wo).map((label) => (
                          <span key={label} className="ov-chip">
                            {label}
                          </span>
                        ))}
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
            <h2>{detail ? detail.workOrder.wo_number : "Detail Work Order"}</h2>
            {canViewFinance && detail?.invoiceSummary && (
              <button
                type="button"
                className="primary ov-btn-sm"
                onClick={() =>
                  detail.invoiceSummary &&
                  onOpenInvoice(detail.invoiceSummary.id)
                }
              >
                <Icon name="bill" size={16} />
                Buka Invoice {detail.invoiceSummary.invoice_number || "(Draft)"}
              </button>
            )}
          </header>
          <div className="surface ov-detail-surface">
            {!selectedId ? (
              <p className="empty">
                Pilih Work Order di sisi kiri untuk mengelola approval, progres
                pengerjaan, checklist QC, dan serah terima.
              </p>
            ) : loadingDetail || !detail ? (
              <p className="empty">Memuat detail Work Order...</p>
            ) : (
              <div className="ov-detail-body">
                <div className="ov-detail-head">
                  <div>
                    <span className="ov-mono">
                      {detail.workOrder.wo_number}
                      {detail.workOrder.booking_id
                        ? " · Booking"
                        : " · Walk-in"}
                    </span>
                    <h3>{detail.workOrder.service_summary}</h3>
                  </div>
                  <span className={`status st-wo-${detail.workOrder.status}`}>
                    <i />
                    {WO_STATUS_LABELS[detail.workOrder.status]}
                  </span>
                </div>

                <div className="ov-meta-grid">
                  <div>
                    <small>Kendaraan</small>
                    <strong>
                      {detail.vehicle
                        ? `${detail.vehicle.plate_number} — ${detail.vehicle.make_model}`
                        : "—"}
                    </strong>
                  </div>
                  {detail.customer && (
                    <div>
                      <small>Pelanggan</small>
                      <strong>
                        {detail.customer.full_name} (
                        {detail.customer.phone_display})
                      </strong>
                    </div>
                  )}
                  <div>
                    <small>Check-in (WIB)</small>
                    <strong>
                      {formatWibDisplay(detail.workOrder.checked_in_at)}
                    </strong>
                  </div>
                  <div>
                    <small>Estimasi Selesai</small>
                    <strong>
                      {detail.workOrder.estimated_end_at
                        ? formatWibDisplay(detail.workOrder.estimated_end_at)
                        : "Belum ditetapkan"}
                    </strong>
                  </div>
                  {logisticsLabels(detail.workOrder).length > 0 && (
                    <div>
                      <small>Antar/Jemput</small>
                      <strong>
                        {logisticsLabels(detail.workOrder).join(" · ")}
                        {detail.pickupNotes ? ` — ${detail.pickupNotes}` : ""}
                      </strong>
                    </div>
                  )}
                </div>

                {detail.arrivalCondition && (
                  <div className="ov-block">
                    <h4>Kondisi Saat Datang</h4>
                    {ARRIVAL_CONDITION_FIELDS.map(({ key, label }) => (
                      <p key={key}>
                        {label}:{" "}
                        <strong>
                          {detail.arrivalCondition?.[key] || "tidak dicatat"}
                        </strong>
                      </p>
                    ))}
                    <p className="ov-hint">
                      Dicatat{" "}
                      {formatWibDisplay(detail.arrivalCondition.recordedAt)}
                      {detail.arrivalCondition.recordedByName
                        ? ` oleh ${detail.arrivalCondition.recordedByName}`
                        : ""}
                    </p>
                  </div>
                )}

                {/* 1. Simple Job Approval */}
                <div className="ov-block">
                  <h4>1. Persetujuan Pekerjaan</h4>
                  {detail.workOrder.job_approved && !editingApproval ? (
                    <div className="ov-ok-box">
                      <Icon name="check" size={18} />
                      <div>
                        <strong>
                          Disetujui oleh {detail.workOrder.approved_by_name}
                        </strong>
                        <small>
                          {detail.workOrder.approved_at
                            ? formatWibDisplay(detail.workOrder.approved_at)
                            : ""}
                          {detail.workOrder.approval_note
                            ? ` · ${detail.workOrder.approval_note}`
                            : ""}
                        </small>
                        {canEditApproval && (
                          <button
                            type="button"
                            className="ov-link"
                            onClick={() => setEditingApproval(true)}
                          >
                            Ubah Persetujuan
                          </button>
                        )}
                      </div>
                    </div>
                  ) : canEditApproval ? (
                    <form onSubmit={handleApproveJob} className="ov-form-grid">
                      <label className="ov-field">
                        <span>Nama Penyetuju (Pelanggan / PIC) *</span>
                        <input
                          type="text"
                          required
                          value={approvedByName}
                          onChange={(e) => setApprovedByName(e.target.value)}
                          placeholder="Nama pelanggan yang menyetujui"
                        />
                      </label>
                      <label className="ov-field">
                        <span>Catatan Persetujuan</span>
                        <input
                          type="text"
                          value={approvalNote}
                          onChange={(e) => setApprovalNote(e.target.value)}
                          placeholder="Mis. Setuju estimasi layanan & durasi"
                        />
                      </label>
                      <div className="ov-actions ov-span-2">
                        <button
                          type="submit"
                          className="primary"
                          disabled={savingAction}
                        >
                          <Icon name="check" size={16} />
                          {editingApproval
                            ? "Simpan Perubahan Persetujuan"
                            : "Catat Persetujuan Pekerjaan"}
                        </button>
                        {editingApproval && (
                          <button
                            type="button"
                            className="ov-btn"
                            onClick={() => {
                              const saved = workOrderFormFrom(detail);
                              setApprovedByName(saved.approvedByName);
                              setApprovalNote(saved.approvalNote);
                              setEditingApproval(false);
                            }}
                          >
                            Batal
                          </button>
                        )}
                      </div>
                    </form>
                  ) : (
                    <p className="ov-hint">
                      Menunggu persetujuan pekerjaan dicatat oleh staf frontdesk
                      sebelum pengerjaan dimulai.
                    </p>
                  )}
                </div>

                {/* 2. Status Progression */}
                {canProgress &&
                  detail.workOrder.status !== "handed_over" &&
                  detail.workOrder.status !== "cancelled" && (
                    <div className="ov-block">
                      <h4>2. Progres Status Pengerjaan</h4>
                      <div className="ov-actions">
                        {detail.workOrder.status === "checked_in" && (
                          <button
                            type="button"
                            className="primary"
                            disabled={
                              savingAction || !detail.workOrder.job_approved
                            }
                            title={
                              detail.workOrder.job_approved
                                ? "Mulai pengerjaan"
                                : "Catat persetujuan pekerjaan terlebih dahulu"
                            }
                            onClick={() =>
                              void handleStatusChange("in_progress")
                            }
                          >
                            Mulai Pengerjaan
                          </button>
                        )}
                        {detail.workOrder.status === "in_progress" && (
                          <button
                            type="button"
                            className="primary"
                            disabled={savingAction}
                            onClick={() => void handleStatusChange("qc")}
                          >
                            Masuk Tahap QC
                          </button>
                        )}
                        {detail.workOrder.status === "qc" && (
                          <>
                            <button
                              type="button"
                              className="primary"
                              disabled={
                                savingAction || !detail.workOrder.qc_passed
                              }
                              title={
                                detail.workOrder.qc_passed
                                  ? "Tandai kendaraan siap diambil"
                                  : "Luluskan checklist QC terlebih dahulu"
                              }
                              onClick={() => void handleStatusChange("ready")}
                            >
                              Tandai Siap Ambil
                            </button>
                            <button
                              type="button"
                              className="ov-btn"
                              disabled={savingAction}
                              onClick={() =>
                                void handleStatusChange("in_progress")
                              }
                            >
                              Kembali ke Pengerjaan
                            </button>
                          </>
                        )}
                        {detail.workOrder.status === "ready" && (
                          <button
                            type="button"
                            className="ov-btn"
                            disabled={savingAction}
                            onClick={() => void handleStatusChange("qc")}
                          >
                            Periksa Ulang QC
                          </button>
                        )}
                        {canCheckIn &&
                          confirmCancelWoId !== detail.workOrder.id && (
                            <button
                              type="button"
                              className="ov-btn ov-btn-danger"
                              disabled={savingAction}
                              onClick={() =>
                                setConfirmCancelWoId(detail.workOrder.id)
                              }
                            >
                              Batalkan WO
                            </button>
                          )}
                        {canCheckIn &&
                          confirmCancelWoId === detail.workOrder.id && (
                            <div className="ov-actions">
                              <span>Yakin batalkan WO ini?</span>
                              <button
                                type="button"
                                className="ov-btn ov-btn-danger"
                                disabled={savingAction}
                                onClick={() => {
                                  const targetId = confirmCancelWoId;
                                  setConfirmCancelWoId(null);
                                  void handleStatusChange(
                                    "cancelled",
                                    targetId,
                                  );
                                }}
                              >
                                Ya, Batalkan WO
                              </button>
                              <button
                                type="button"
                                className="ov-btn"
                                disabled={savingAction}
                                onClick={() => setConfirmCancelWoId(null)}
                              >
                                Batal
                              </button>
                            </div>
                          )}
                      </div>
                    </div>
                  )}

                {/* 3. QC Checklist */}
                <div className="ov-block">
                  <div className="ov-block-head">
                    <h4>3. Checklist QC ({qcItems.length} tahap)</h4>
                    <span
                      className={`ov-chip ${detail.workOrder.qc_passed ? "ok" : ""}`}
                    >
                      {detail.workOrder.qc_passed
                        ? "Lulus QC"
                        : "Belum Lulus QC"}
                    </span>
                  </div>
                  <ul className="ov-checklist">
                    {qcItems.map((entry, idx) => (
                      <li key={`${entry.item}-${idx}`}>
                        <label className="ov-check-row">
                          <input
                            type="checkbox"
                            disabled={
                              !canProgress ||
                              !canSaveQc(detail.workOrder.status)
                            }
                            checked={entry.passed}
                            onChange={(e) => {
                              const next = [...qcItems];
                              next[idx] = {
                                ...entry,
                                passed: e.target.checked,
                              };
                              setQcItems(next);
                            }}
                          />
                          <span>{entry.item}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {canProgress && canSaveQc(detail.workOrder.status) && (
                    <div className="ov-qc-footer">
                      {qcItems.length < QC_MAX_ITEMS && (
                        <div className="ov-qc-add">
                          <input
                            type="text"
                            className="ov-input"
                            aria-label="Tambah item checklist QC"
                            maxLength={200}
                            value={qcNewItem}
                            onChange={(e) => setQcNewItem(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") addQcItem();
                            }}
                            placeholder="Tambah item cek (mis. kaca depan bersih)"
                          />
                          <button
                            type="button"
                            className="ov-btn"
                            disabled={qcNewItem.trim().length < 2}
                            onClick={addQcItem}
                          >
                            Tambah Item
                          </button>
                        </div>
                      )}
                      <input
                        type="text"
                        className="ov-input"
                        value={qcNotes}
                        onChange={(e) => setQcNotes(e.target.value)}
                        placeholder="Catatan hasil inspeksi QC..."
                      />
                      <div className="ov-actions">
                        <button
                          type="button"
                          className="primary"
                          disabled={savingAction}
                          onClick={() => void handleSaveQc(true)}
                        >
                          <Icon name="check" size={16} />
                          Simpan QC — Lulus
                        </button>
                        <button
                          type="button"
                          className="ov-btn"
                          disabled={savingAction}
                          onClick={() => void handleSaveQc(false)}
                        >
                          Simpan — Belum Lulus
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {(detail.workOrder.status === "ready" ||
                  detail.workOrder.status === "handed_over") && (
                  <div className="ov-actions">
                    <a
                      className="ov-btn ov-btn-sm"
                      href={`/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/service-record`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Icon name="printer" size={15} />
                      Cetak Ringkasan Servis
                    </a>
                  </div>
                )}

                {/* 4. Handover */}
                {canHandover && (
                  <div className="ov-block">
                    <h4>4. Serah Terima Kendaraan (Handover)</h4>
                    {detail.workOrder.status === "handed_over" ? (
                      <div className="ov-ok-box">
                        <Icon name="check" size={18} />
                        <div>
                          <strong>
                            Diserahkan kepada{" "}
                            {detail.workOrder.handover_receiver_name || "—"}
                          </strong>
                          <small>
                            {detail.workOrder.handed_over_at
                              ? formatWibDisplay(
                                  detail.workOrder.handed_over_at,
                                )
                              : ""}
                            {detail.workOrder.handover_notes
                              ? ` · ${detail.workOrder.handover_notes}`
                              : ""}
                          </small>
                        </div>
                      </div>
                    ) : detail.workOrder.status === "ready" ? (
                      <form onSubmit={handleHandover} className="ov-form-grid">
                        <label className="ov-field">
                          <span>Nama Penerima Kendaraan *</span>
                          <input
                            type="text"
                            required
                            value={receiverName}
                            onChange={(e) => setReceiverName(e.target.value)}
                            placeholder="Nama pelanggan / perwakilan"
                          />
                        </label>
                        <label className="ov-field">
                          <span>Catatan Serah Terima</span>
                          <input
                            type="text"
                            value={handoverNotes}
                            onChange={(e) => setHandoverNotes(e.target.value)}
                            placeholder="Mis. Kunci diserahkan, pelanggan cek bodi OK"
                          />
                        </label>
                        <div className="ov-actions ov-span-2">
                          <button
                            type="submit"
                            className="primary"
                            disabled={savingAction}
                          >
                            <Icon name="check" size={16} />
                            Catat Serah Terima Selesai
                          </button>
                        </div>
                      </form>
                    ) : (
                      <p className="ov-hint">
                        Serah terima tersedia setelah Work Order lulus QC dan
                        berstatus <strong>Siap Ambil</strong>.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
