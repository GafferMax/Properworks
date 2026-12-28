import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  type AuthUser,
  type BookingItem,
  type CustomerItem,
  OsApiError,
  type QcChecklistItem,
  type ServiceItem,
  type VehicleItem,
  type WorkOrderDetailResponse,
  type WorkOrderItem,
  type WorkOrderStatus,
  canStartWork,
  formatIdr,
  formatWibDisplay,
  osFetch,
} from "./api-client";

interface WorkOrdersPanelProps {
  user: AuthUser;
  permissions: string[];
  services: ServiceItem[];
  initialBookingId?: string | null;
  onClearInitialBooking?: () => void;
  initialWorkOrderId?: string | null;
  onClearInitialWorkOrder?: () => void;
  onOpenInvoice?: (invoiceId: string) => void;
}

const WO_STATUS_META: Record<
  WorkOrderStatus,
  { label: string; badgeClass: string }
> = {
  checked_in: {
    label: "Check-in",
    badgeClass: "bg-sky-500/20 text-sky-200 border border-sky-400/35",
  },
  in_progress: {
    label: "In Progress",
    badgeClass: "bg-amber-500/20 text-amber-200 border border-amber-400/35",
  },
  qc: {
    label: "QC",
    badgeClass: "bg-purple-500/20 text-purple-200 border border-purple-400/35",
  },
  ready: {
    label: "Siap Ambil",
    badgeClass:
      "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35",
  },
  handed_over: {
    label: "Handover",
    badgeClass: "bg-[#eaff00]/20 text-[#eaff00] border border-[#eaff00]/40",
  },
  cancelled: {
    label: "Dibatalkan",
    badgeClass: "bg-white/10 text-white/60 border border-white/15",
  },
};

function parseChecklist(raw: string): QcChecklistItem[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => ({
        item: typeof entry.item === "string" ? entry.item : "",
        passed: Boolean(entry.passed),
        note: typeof entry.note === "string" ? entry.note : "",
      }))
      .filter((entry) => entry.item.length > 0);
  } catch {
    return [];
  }
}

export default function WorkOrdersPanel({
  permissions,
  services,
  initialBookingId,
  onClearInitialBooking,
  initialWorkOrderId,
  onClearInitialWorkOrder,
  onOpenInvoice,
}: WorkOrdersPanelProps) {
  const canCheckIn = permissions.includes("work_orders:checkin");
  const canProgress = permissions.includes("work_orders:progress");
  const canHandover = permissions.includes("work_orders:handover");
  const canReadInvoices = permissions.includes("invoices:read");
  const hidePii = !permissions.includes("customers:read");

  const listReqRef = useRef(0);
  const detailReqRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [workOrders, setWorkOrders] = useState<WorkOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialWorkOrderId || null,
  );
  const [detail, setDetail] = useState<WorkOrderDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Check-in controls
  const [showCheckInMode, setShowCheckInMode] = useState<
    "none" | "booking" | "walkin"
  >(initialBookingId ? "booking" : "none");
  const [confirmedBookings, setConfirmedBookings] = useState<BookingItem[]>([]);
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [ciBookingId, setCiBookingId] = useState(initialBookingId || "");
  const [ciCustomerId, setCiCustomerId] = useState("");
  const [ciVehicleId, setCiVehicleId] = useState("");
  const [ciServiceId, setCiServiceId] = useState(services[0]?.id || "");
  const [ciSummary, setCiSummary] = useState("");
  const [ciIdempotencyKey, setCiIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );
  const [submittingCheckIn, setSubmittingCheckIn] = useState(false);

  // Approval, QC, handover states
  const [approvalName, setApprovalName] = useState("");
  const [approvalNote, setApprovalNote] = useState("");
  const [qcItems, setQcItems] = useState<QcChecklistItem[]>([]);
  const [qcNewItem, setQcNewItem] = useState("");
  const [qcOverallPassed, setQcOverallPassed] = useState(false);
  const [qcNotes, setQcNotes] = useState("");
  const [handoverName, setHandoverName] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");
  const [confirmCancelWo, setConfirmCancelWo] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const loadWorkOrders = useCallback(async () => {
    const reqId = ++listReqRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (overdueOnly) params.set("overdueOnly", "1");
      const query = params.toString();
      const res = await osFetch<{ workOrders: WorkOrderItem[] }>(
        `/api/os/work-orders${query ? `?${query}` : ""}`,
      );
      if (reqId !== listReqRef.current) return;
      setWorkOrders(res.workOrders);
    } catch (err) {
      if (reqId !== listReqRef.current) return;
      setWorkOrders([]);
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat daftar Work Order.",
      });
    } finally {
      if (reqId === listReqRef.current) setLoading(false);
    }
  }, [statusFilter, overdueOnly]);

  const loadCheckInOptions = useCallback(async () => {
    if (!canCheckIn) return;
    try {
      const [bookRes, custRes, vehRes] = await Promise.all([
        osFetch<{ bookings: BookingItem[] }>(
          "/api/os/bookings?status=confirmed",
        ),
        osFetch<{ customers: CustomerItem[] }>("/api/os/customers"),
        osFetch<{ vehicles: VehicleItem[] }>("/api/os/vehicles"),
      ]);
      setConfirmedBookings(bookRes.bookings);
      setCustomers(custRes.customers);
      setVehicles(vehRes.vehicles);
    } catch {
      // Non-blocking option load
    }
  }, [canCheckIn]);

  const loadDetail = useCallback(async (id: string) => {
    const reqId = ++detailReqRef.current;
    setDetailLoading(true);
    setConfirmCancelWo(false);
    try {
      const res = await osFetch<WorkOrderDetailResponse>(
        `/api/os/work-orders/${encodeURIComponent(id)}`,
      );
      if (reqId !== detailReqRef.current || activeIdRef.current !== id) return;
      setDetail(res);
      setApprovalName(
        res.workOrder.approved_by_name || res.customer?.full_name || "",
      );
      setApprovalNote(res.workOrder.approval_note || "");
      setQcItems(parseChecklist(res.workOrder.qc_checklist_json));
      setQcOverallPassed(res.workOrder.qc_passed);
      setQcNotes(res.workOrder.qc_notes || "");
      setHandoverName(
        res.workOrder.handover_receiver_name || res.customer?.full_name || "",
      );
      setHandoverNotes(res.workOrder.handover_notes || "");
    } catch (err) {
      if (reqId !== detailReqRef.current) return;
      setDetail(null);
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat detail Work Order.",
      });
    } finally {
      if (reqId === detailReqRef.current) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkOrders();
  }, [loadWorkOrders]);

  useEffect(() => {
    void loadCheckInOptions();
  }, [loadCheckInOptions]);

  useEffect(() => {
    if (initialBookingId && canCheckIn) {
      setShowCheckInMode("booking");
      setCiBookingId(initialBookingId);
      setCiIdempotencyKey(crypto.randomUUID());
    }
  }, [initialBookingId, canCheckIn]);

  useEffect(() => {
    if (!initialWorkOrderId) return;
    setSelectedId(initialWorkOrderId);
    onClearInitialWorkOrder?.();
  }, [initialWorkOrderId, onClearInitialWorkOrder]);

  useEffect(() => {
    activeIdRef.current = selectedId;
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  const filteredVehicles = ciCustomerId
    ? vehicles.filter((v) => v.customer_id === ciCustomerId)
    : [];

  async function handleCheckInBooking(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setBanner(null);
    if (!ciBookingId) {
      setBanner({
        kind: "error",
        text: "Pilih booking berstatus Dikonfirmasi untuk check-in.",
      });
      return;
    }
    setSubmittingCheckIn(true);
    try {
      const res = await osFetch<{
        workOrder: WorkOrderItem;
        draftInvoice: { id: string };
        created: boolean;
      }>("/api/os/work-orders/check-in", {
        method: "POST",
        body: JSON.stringify({
          bookingId: ciBookingId,
          idempotencyKey: ciIdempotencyKey,
        }),
      });
      setBanner({
        kind: "success",
        text: res.created
          ? `Check-in berhasil: ${res.workOrder.wo_number} dan draft invoice dibuat.`
          : `Check-in idempoten: menampilkan ${res.workOrder.wo_number} yang sudah ada.`,
      });
      setShowCheckInMode("none");
      setCiBookingId("");
      setCiIdempotencyKey(crypto.randomUUID());
      onClearInitialBooking?.();
      await Promise.all([loadWorkOrders(), loadCheckInOptions()]);
      setSelectedId(res.workOrder.id);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal melakukan check-in Work Order.",
      });
    } finally {
      setSubmittingCheckIn(false);
    }
  }

  async function handleCheckInWalkIn(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setBanner(null);
    setSubmittingCheckIn(true);
    try {
      const res = await osFetch<{
        workOrder: WorkOrderItem;
        created: boolean;
      }>("/api/os/work-orders/check-in", {
        method: "POST",
        body: JSON.stringify({
          customerId: ciCustomerId,
          vehicleId: ciVehicleId,
          serviceId: ciServiceId || undefined,
          serviceSummary: ciSummary.trim() || undefined,
          idempotencyKey: ciIdempotencyKey,
        }),
      });
      setBanner({
        kind: "success",
        text: res.created
          ? `Check-in walk-in berhasil: ${res.workOrder.wo_number}.`
          : `Check-in idempoten: menampilkan ${res.workOrder.wo_number} yang sudah ada.`,
      });
      setShowCheckInMode("none");
      setCiCustomerId("");
      setCiVehicleId("");
      setCiSummary("");
      setCiIdempotencyKey(crypto.randomUUID());
      await loadWorkOrders();
      setSelectedId(res.workOrder.id);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal check-in walk-in Work Order.",
      });
    } finally {
      setSubmittingCheckIn(false);
    }
  }

  async function handleApproveJob(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!detail) return;
    setBanner(null);
    setBusyAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/approve`,
        {
          method: "POST",
          body: JSON.stringify({
            approvedByName: approvalName.trim(),
            note: approvalNote.trim(),
          }),
        },
      );
      setBanner({ kind: "success", text: "Persetujuan pekerjaan tercatat." });
      await Promise.all([loadDetail(detail.workOrder.id), loadWorkOrders()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menyimpan persetujuan pekerjaan.",
      });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleStatusChange(
    nextStatus: "in_progress" | "qc" | "ready" | "cancelled",
  ) {
    if (!detail) return;
    setBanner(null);
    setBusyAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/status`,
        {
          method: "POST",
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      setBanner({
        kind: "success",
        text: `Status Work Order diperbarui ke ${WO_STATUS_META[nextStatus].label}.`,
      });
      await Promise.all([loadDetail(detail.workOrder.id), loadWorkOrders()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mengubah status Work Order.",
      });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveQc(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setBanner(null);
    setBusyAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/qc`,
        {
          method: "POST",
          body: JSON.stringify({
            passed: qcOverallPassed,
            checklist: qcItems,
            notes: qcNotes.trim(),
          }),
        },
      );
      setBanner({
        kind: "success",
        text: qcOverallPassed
          ? "QC disimpan sebagai LULUS."
          : "Hasil QC disimpan (belum lulus).",
      });
      await Promise.all([loadDetail(detail.workOrder.id), loadWorkOrders()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError ? err.message : "Gagal menyimpan hasil QC.",
      });
    } finally {
      setBusyAction(false);
    }
  }

  async function handleHandover(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setBanner(null);
    setBusyAction(true);
    try {
      await osFetch(
        `/api/os/work-orders/${encodeURIComponent(detail.workOrder.id)}/handover`,
        {
          method: "POST",
          body: JSON.stringify({
            receiverName: handoverName.trim(),
            notes: handoverNotes.trim(),
          }),
        },
      );
      setBanner({
        kind: "success",
        text: "Serah terima kendaraan berhasil dicatat.",
      });
      await Promise.all([loadDetail(detail.workOrder.id), loadWorkOrders()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mencatat serah terima.",
      });
    } finally {
      setBusyAction(false);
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

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
        <div className="flex flex-wrap items-center justify-between gap-[0.75rem]">
          <div>
            <h2 className="text-[1.25rem] font-semibold text-white">
              Work Order &amp; QC Workshop
            </h2>
            <p className="mt-[0.2187rem] text-[0.875rem] text-white/65">
              WO dibuat hanya saat kendaraan benar-benar check-in (D27), tanpa
              log perpindahan bay atau unggah foto (D31).
            </p>
          </div>

          {canCheckIn ? (
            <div className="flex flex-wrap gap-[0.5rem]">
              <button
                type="button"
                onClick={() => {
                  setShowCheckInMode(
                    showCheckInMode === "booking" ? "none" : "booking",
                  );
                  setCiIdempotencyKey(crypto.randomUUID());
                }}
                className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[0.875rem] py-[0.5rem] text-[0.875rem] font-semibold text-black hover:bg-[#f4ff5c]"
              >
                + Check-in dari Booking
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCheckInMode(
                    showCheckInMode === "walkin" ? "none" : "walkin",
                  );
                  setCiIdempotencyKey(crypto.randomUUID());
                }}
                className="cursor-pointer rounded-[0.2813rem] border border-[#eaff00]/50 px-[0.875rem] py-[0.5rem] text-[0.875rem] font-semibold text-[#eaff00] hover:bg-[#eaff00]/10"
              >
                + Check-in Walk-in
              </button>
            </div>
          ) : null}
        </div>

        <div className="mt-[1rem] flex flex-wrap items-center gap-[0.5rem]">
          {[
            ["", "Semua"],
            ["checked_in", "Check-in"],
            ["in_progress", "In Progress"],
            ["qc", "QC"],
            ["ready", "Siap Ambil"],
            ["handed_over", "Handover"],
            ["cancelled", "Dibatalkan"],
          ].map(([value, label]) => (
            <button
              key={value || "all"}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={`cursor-pointer rounded-[0.25rem] px-[0.75rem] py-[0.375rem] text-[0.8125rem] font-medium transition ${
                statusFilter === value
                  ? "bg-[#eaff00] font-semibold text-black"
                  : "border border-white/15 bg-white/5 text-white/80 hover:border-white/30"
              }`}
            >
              {label}
            </button>
          ))}
          <label className="ml-[0.375rem] flex cursor-pointer items-center gap-[0.375rem] text-[0.8125rem] text-white/80">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
              className="h-[0.9375rem] w-[0.9375rem] accent-[#eaff00]"
            />
            <span>Terlambat saja</span>
          </label>
        </div>

        {showCheckInMode === "booking" && canCheckIn ? (
          <form
            onSubmit={handleCheckInBooking}
            className="mt-[1.125rem] space-y-[0.75rem] rounded-[0.375rem] border border-[#eaff00]/30 bg-[#18181c] p-[1.125rem]"
          >
            <h3 className="text-[1rem] font-semibold text-white">
              Check-in Kendaraan dari Booking Dikonfirmasi
            </h3>
            <label className="grid gap-[0.25rem]">
              <span className="text-[0.8125rem] text-white/75">
                Pilih Booking *
              </span>
              <select
                required
                value={ciBookingId}
                onChange={(e) => setCiBookingId(e.target.value)}
                className="pw-input"
              >
                <option value="">-- Pilih booking confirmed --</option>
                {confirmedBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.reference_code} · {b.service_name}
                    {b.plate_number ? ` · ${b.plate_number}` : " (tanpa plat)"}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-[0.5rem]">
              <button
                type="submit"
                disabled={submittingCheckIn}
                className="cursor-pointer rounded-[0.25rem] bg-[#eaff00] px-[1rem] py-[0.5rem] text-[0.875rem] font-semibold text-black disabled:opacity-60"
              >
                {submittingCheckIn
                  ? "Memproses..."
                  : "Check-in & Buat Draft Invoice"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCheckInMode("none");
                  onClearInitialBooking?.();
                }}
                className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[0.875rem] py-[0.5rem] text-[0.875rem] text-white"
              >
                Batal
              </button>
            </div>
          </form>
        ) : null}

        {showCheckInMode === "walkin" && canCheckIn ? (
          <form
            onSubmit={handleCheckInWalkIn}
            className="mt-[1.125rem] space-y-[0.75rem] rounded-[0.375rem] border border-[#eaff00]/30 bg-[#18181c] p-[1.125rem]"
          >
            <h3 className="text-[1rem] font-semibold text-white">
              Check-in Walk-in Langsung (Tanpa Booking Web)
            </h3>
            <div className="grid gap-[0.75rem] md:grid-cols-2">
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Pelanggan *
                </span>
                <select
                  required
                  value={ciCustomerId}
                  onChange={(e) => {
                    setCiCustomerId(e.target.value);
                    setCiVehicleId("");
                  }}
                  className="pw-input"
                >
                  <option value="">-- Pilih pelanggan --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name} ({c.phone_display})
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Kendaraan *
                </span>
                <select
                  required
                  value={ciVehicleId}
                  onChange={(e) => setCiVehicleId(e.target.value)}
                  className="pw-input"
                >
                  <option value="">-- Pilih kendaraan --</option>
                  {filteredVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate_number} — {v.make_model}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">Layanan</span>
                <select
                  value={ciServiceId}
                  onChange={(e) => setCiServiceId(e.target.value)}
                  className="pw-input"
                >
                  <option value="">-- Kustom / Tanpa Katalog --</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.category})
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Ringkasan Pekerjaan
                </span>
                <input
                  type="text"
                  value={ciSummary}
                  onChange={(e) => setCiSummary(e.target.value)}
                  placeholder="Mis. Detailing Exterior & Interior"
                  className="pw-input"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-[0.5rem]">
              <button
                type="submit"
                disabled={submittingCheckIn}
                className="cursor-pointer rounded-[0.25rem] bg-[#eaff00] px-[1rem] py-[0.5rem] text-[0.875rem] font-semibold text-black disabled:opacity-60"
              >
                {submittingCheckIn ? "Memproses..." : "Check-in Walk-in"}
              </button>
              <button
                type="button"
                onClick={() => setShowCheckInMode("none")}
                className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[0.875rem] py-[0.5rem] text-[0.875rem] text-white"
              >
                Batal
              </button>
            </div>
          </form>
        ) : null}
      </section>

      <div className="grid gap-[1.25rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
          <h3 className="text-[1.0312rem] font-semibold text-white">
            Daftar Work Order ({workOrders.length})
          </h3>
          {loading ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Memuat daftar Work Order...
            </p>
          ) : workOrders.length === 0 ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Belum ada Work Order pada filter ini.
            </p>
          ) : (
            <ul className="mt-[0.875rem] space-y-[0.5625rem]">
              {workOrders.map((wo) => {
                const statusInfo = WO_STATUS_META[wo.status];
                const isSelected = wo.id === selectedId;
                return (
                  <li key={wo.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(wo.id)}
                      className={`w-full cursor-pointer rounded-[0.3438rem] border p-[0.8125rem] text-left transition ${
                        isSelected
                          ? "border-[#eaff00] bg-[#eaff00]/10"
                          : "border-white/10 bg-[#18181c] hover:border-white/30"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-[0.375rem]">
                        <span className="font-mono text-[0.8125rem] text-[#eaff00]">
                          {wo.wo_number}
                        </span>
                        <span
                          className={`rounded-[0.1875rem] px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] uppercase ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                      </div>
                      <div className="mt-[0.25rem] text-[1rem] font-semibold text-white">
                        {wo.service_summary}
                        {wo.plate_number ? ` · ${wo.plate_number}` : ""}
                      </div>
                      {!hidePii && wo.customer_name ? (
                        <div className="mt-[0.125rem] text-[0.8125rem] text-white/70">
                          {wo.customer_name}
                        </div>
                      ) : null}
                      <div className="mt-[0.2813rem] flex flex-wrap gap-[0.3125rem] text-[0.75rem]">
                        <span
                          className={`rounded-[0.1563rem] border px-[0.3438rem] py-[0.0937rem] font-mono uppercase ${
                            wo.job_approved
                              ? "border-emerald-400/35 text-emerald-200"
                              : "border-amber-400/35 text-amber-200"
                          }`}
                        >
                          {wo.job_approved ? "Disetujui" : "Menunggu Approval"}
                        </span>
                        <span
                          className={`rounded-[0.1563rem] border px-[0.3438rem] py-[0.0937rem] font-mono uppercase ${
                            wo.qc_passed
                              ? "border-emerald-400/35 text-emerald-200"
                              : "border-white/15 text-white/60"
                          }`}
                        >
                          {wo.qc_passed ? "QC Lulus" : "QC Pending"}
                        </span>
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
              Pilih Work Order untuk mengelola persetujuan pekerjaan, status
              pengerjaan, checklist QC, dan serah terima.
            </p>
          ) : detailLoading || !detail ? (
            <p className="text-[0.9375rem] text-white/60">
              Memuat detail Work Order...
            </p>
          ) : (
            <div className="space-y-[1.25rem]">
              <div className="flex flex-wrap items-start justify-between gap-[0.625rem]">
                <div>
                  <span className="font-mono text-[0.8125rem] text-[#eaff00]">
                    {detail.workOrder.wo_number}
                  </span>
                  <h3 className="mt-[0.1875rem] text-[1.25rem] font-semibold text-white">
                    {detail.workOrder.service_summary}
                  </h3>
                  <p className="mt-[0.125rem] text-[0.875rem] text-white/70">
                    {detail.vehicle?.plate_number} —{" "}
                    {detail.vehicle?.make_model}
                    {detail.vehicle?.color ? ` (${detail.vehicle.color})` : ""}
                  </p>
                  {!hidePii && detail.customer ? (
                    <p className="mt-[0.125rem] text-[0.8125rem] text-white/65">
                      {detail.customer.full_name} ·{" "}
                      {detail.customer.phone_display}
                    </p>
                  ) : null}
                </div>
                <span
                  className={`rounded-[0.2187rem] px-[0.5625rem] py-[0.1875rem] font-mono text-[0.75rem] uppercase ${WO_STATUS_META[detail.workOrder.status].badgeClass}`}
                >
                  {WO_STATUS_META[detail.workOrder.status].label}
                </span>
              </div>

              {canReadInvoices && detail.invoiceSummary && onOpenInvoice ? (
                <div className="flex flex-wrap items-center justify-between gap-[0.625rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.8125rem] text-[0.875rem]">
                  <div>
                    <span className="block font-mono text-[0.75rem] text-white/55 uppercase">
                      Invoice Terkait ({detail.invoiceSummary.status})
                    </span>
                    <strong className="text-white">
                      {detail.invoiceSummary.invoice_number ||
                        "DRAFT (Belum Bernomor)"}{" "}
                      · {formatIdr(detail.invoiceSummary.total_idr)} (Sisa:{" "}
                      {formatIdr(detail.invoiceSummary.balance_idr)})
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenInvoice(detail.invoiceSummary?.id || "")
                    }
                    className="cursor-pointer rounded-[0.25rem] border border-[#eaff00]/50 px-[0.75rem] py-[0.375rem] text-[0.8125rem] font-semibold text-[#eaff00] hover:bg-[#eaff00]/10"
                  >
                    Buka Invoice
                  </button>
                </div>
              ) : null}

              {canCheckIn &&
              detail.workOrder.status !== "handed_over" &&
              detail.workOrder.status !== "cancelled" ? (
                <form
                  onSubmit={handleApproveJob}
                  className="space-y-[0.625rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.9375rem]"
                >
                  <h4 className="text-[1rem] font-semibold text-white">
                    Persetujuan Pekerjaan{" "}
                    {detail.workOrder.job_approved ? "(Tercatat)" : "(Wajib)"}
                  </h4>
                  <div className="grid gap-[0.625rem] sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      aria-label="Nama pemberi persetujuan"
                      value={approvalName}
                      onChange={(e) => setApprovalName(e.target.value)}
                      placeholder="Nama pelanggan / pemberi izin"
                      className="pw-input"
                    />
                    <input
                      type="text"
                      aria-label="Catatan persetujuan pekerjaan"
                      value={approvalNote}
                      onChange={(e) => setApprovalNote(e.target.value)}
                      placeholder="Catatan singkat (opsional)"
                      className="pw-input"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="cursor-pointer rounded-[0.25rem] bg-white/15 px-[0.8125rem] py-[0.4063rem] text-[0.8125rem] font-semibold text-white hover:bg-[#eaff00] hover:text-black disabled:opacity-60"
                  >
                    Simpan Persetujuan
                  </button>
                </form>
              ) : null}

              {canProgress &&
              detail.workOrder.status !== "handed_over" &&
              detail.workOrder.status !== "cancelled" ? (
                <div className="flex flex-wrap gap-[0.5rem]">
                  {detail.workOrder.status === "checked_in" ||
                  detail.workOrder.status === "qc" ? (
                    <button
                      type="button"
                      disabled={busyAction || !canStartWork(detail.workOrder)}
                      title={
                        !canStartWork(detail.workOrder)
                          ? "Catat persetujuan pekerjaan terlebih dahulu"
                          : undefined
                      }
                      onClick={() => void handleStatusChange("in_progress")}
                      className="cursor-pointer rounded-[0.25rem] bg-amber-400 px-[0.8125rem] py-[0.4063rem] text-[0.8125rem] font-semibold text-black disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Mulai / Lanjut Pengerjaan
                    </button>
                  ) : null}
                  {detail.workOrder.status === "in_progress" ||
                  detail.workOrder.status === "ready" ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleStatusChange("qc")}
                      className="cursor-pointer rounded-[0.25rem] border border-purple-400/45 bg-purple-500/15 px-[0.8125rem] py-[0.4063rem] text-[0.8125rem] text-purple-100 disabled:opacity-60"
                    >
                      Pindah ke QC
                    </button>
                  ) : null}
                  {detail.workOrder.status === "qc" ? (
                    <button
                      type="button"
                      disabled={busyAction || !detail.workOrder.qc_passed}
                      title={
                        !detail.workOrder.qc_passed
                          ? "Simpan QC sebagai lulus terlebih dahulu"
                          : undefined
                      }
                      onClick={() => void handleStatusChange("ready")}
                      className="cursor-pointer rounded-[0.25rem] bg-emerald-400 px-[0.8125rem] py-[0.4063rem] text-[0.8125rem] font-semibold text-black disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Tandai Siap Ambil
                    </button>
                  ) : null}
                  {canCheckIn && !confirmCancelWo ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => setConfirmCancelWo(true)}
                      className="cursor-pointer rounded-[0.25rem] border border-red-400/40 bg-red-500/10 px-[0.8125rem] py-[0.4063rem] text-[0.8125rem] text-red-200 disabled:opacity-60"
                    >
                      Batalkan WO
                    </button>
                  ) : null}
                  {canCheckIn && confirmCancelWo ? (
                    <div className="flex flex-wrap items-center gap-[0.4375rem] rounded-[0.25rem] border border-red-400/50 bg-red-500/15 px-[0.625rem] py-[0.3438rem]">
                      <span className="text-[0.8125rem] text-red-100">
                        Yakin batalkan WO ini?
                      </span>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => {
                          setConfirmCancelWo(false);
                          void handleStatusChange("cancelled");
                        }}
                        className="cursor-pointer rounded-[0.2187rem] bg-red-400 px-[0.625rem] py-[0.25rem] text-[0.8125rem] font-semibold text-black disabled:opacity-60"
                      >
                        Ya, Batalkan WO
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => setConfirmCancelWo(false)}
                        className="cursor-pointer rounded-[0.2187rem] border border-white/25 px-[0.625rem] py-[0.25rem] text-[0.8125rem] text-white"
                      >
                        Batal
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {canProgress &&
              (detail.workOrder.status === "in_progress" ||
                detail.workOrder.status === "qc") ? (
                <form
                  onSubmit={handleSaveQc}
                  className="space-y-[0.6875rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.9375rem]"
                >
                  <h4 className="text-[1rem] font-semibold text-white">
                    Checklist Quality Control (QC)
                  </h4>
                  <ul className="space-y-[0.4375rem]">
                    {qcItems.map((entry, idx) => (
                      <li
                        key={`${entry.item}-${idx}`}
                        className="flex items-center justify-between gap-[0.625rem] rounded-[0.25rem] border border-white/10 bg-[#121215] px-[0.6875rem] py-[0.4688rem]"
                      >
                        <label className="flex cursor-pointer items-center gap-[0.5rem] text-[0.8125rem] text-white/90">
                          <input
                            type="checkbox"
                            checked={entry.passed}
                            onChange={(e) => {
                              const next = qcItems.map((it, i) =>
                                i === idx
                                  ? { ...it, passed: e.target.checked }
                                  : it,
                              );
                              setQcItems(next);
                              if (!e.target.checked) setQcOverallPassed(false);
                            }}
                            className="h-[0.9375rem] w-[0.9375rem] accent-[#eaff00]"
                          />
                          <span>{entry.item}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-[0.5rem]">
                    <input
                      type="text"
                      aria-label="Tambah item checklist QC"
                      value={qcNewItem}
                      onChange={(e) => setQcNewItem(e.target.value)}
                      placeholder="Tambah item cek manual (mis. untuk detailing)"
                      className="pw-input flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = qcNewItem.trim();
                        if (trimmed.length < 2) return;
                        setQcItems([
                          ...qcItems,
                          { item: trimmed, passed: false, note: "" },
                        ]);
                        setQcNewItem("");
                        setQcOverallPassed(false);
                      }}
                      className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white"
                    >
                      + Tambah
                    </button>
                  </div>
                  <label className="flex cursor-pointer items-center gap-[0.4375rem] text-[0.875rem] font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={qcOverallPassed}
                      onChange={(e) => setQcOverallPassed(e.target.checked)}
                      className="h-[0.9375rem] w-[0.9375rem] accent-[#eaff00]"
                    />
                    <span>Tandai QC LULUS secara keseluruhan</span>
                  </label>
                  <input
                    type="text"
                    aria-label="Catatan QC"
                    value={qcNotes}
                    onChange={(e) => setQcNotes(e.target.value)}
                    placeholder="Catatan QC (opsional)"
                    className="pw-input"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="cursor-pointer rounded-[0.25rem] bg-[#eaff00] px-[0.875rem] py-[0.4375rem] text-[0.8125rem] font-semibold text-black disabled:opacity-60"
                  >
                    Simpan Hasil QC
                  </button>
                </form>
              ) : null}

              {canHandover && detail.workOrder.status === "ready" ? (
                <form
                  onSubmit={handleHandover}
                  className="space-y-[0.625rem] rounded-[0.375rem] border border-emerald-400/35 bg-emerald-500/10 p-[0.9375rem]"
                >
                  <h4 className="text-[1rem] font-semibold text-emerald-100">
                    Serah Terima Kendaraan (Handover)
                  </h4>
                  <input
                    type="text"
                    required
                    aria-label="Nama penerima kendaraan"
                    value={handoverName}
                    onChange={(e) => setHandoverName(e.target.value)}
                    placeholder="Nama penerima"
                    className="pw-input"
                  />
                  <input
                    type="text"
                    aria-label="Catatan serah terima"
                    value={handoverNotes}
                    onChange={(e) => setHandoverNotes(e.target.value)}
                    placeholder="Catatan serah terima (kunci/perlengkapan)"
                    className="pw-input"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="cursor-pointer rounded-[0.25rem] bg-emerald-400 px-[0.9375rem] py-[0.4375rem] text-[0.8125rem] font-semibold text-black disabled:opacity-60"
                  >
                    Selesaikan Handover
                  </button>
                </form>
              ) : null}

              {detail.workOrder.handed_over_at ? (
                <div className="rounded-[0.3125rem] border border-[#eaff00]/30 bg-[#eaff00]/10 p-[0.75rem] text-[0.8125rem] text-[#f3ff9c]">
                  Diserahterimakan kepada{" "}
                  <strong>{detail.workOrder.handover_receiver_name}</strong>{" "}
                  pada {formatWibDisplay(detail.workOrder.handed_over_at)}.
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
