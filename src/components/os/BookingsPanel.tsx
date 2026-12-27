import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  type AuthUser,
  type BookingDetailResponse,
  type BookingItem,
  type BookingPrefillDraft,
  type BookingStatus,
  type CalendarItem,
  type CalendarResponse,
  type CustomerItem,
  OsApiError,
  type ReferralChannel,
  type ServiceItem,
  type VehicleItem,
  addDaysWibDateInput,
  formatWibDisplay,
  isoToWibInputParts,
  osFetch,
  resolveManualPickupNotes,
  todayWibDateInput,
} from "./api-client";

type SubTab = "pending" | "all" | "calendar";

interface BookingsPanelProps {
  user: AuthUser;
  permissions: string[];
  services: ServiceItem[];
  prefillDraft?: BookingPrefillDraft | null;
  onClearPrefill?: () => void;
  initialBookingId?: string | null;
  onClearInitialBooking?: () => void;
  onOpenCheckIn?: (bookingId: string) => void;
}

const STATUS_META: Record<
  BookingStatus,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: "Pending",
    badgeClass: "bg-amber-500/20 text-amber-200 border border-amber-400/30",
  },
  confirmed: {
    label: "Dikonfirmasi",
    badgeClass:
      "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30",
  },
  rescheduled: {
    label: "Reschedule",
    badgeClass: "bg-sky-500/20 text-sky-200 border border-sky-400/30",
  },
  declined: {
    label: "Ditolak",
    badgeClass: "bg-red-500/20 text-red-200 border border-red-400/30",
  },
  cancelled: {
    label: "Dibatalkan",
    badgeClass: "bg-white/10 text-white/60 border border-white/15",
  },
  checked_in: {
    label: "Check-in",
    badgeClass: "bg-[#eaff00]/20 text-[#eaff00] border border-[#eaff00]/40",
  },
};

const REFERRAL_META: Record<
  ReferralChannel,
  { label: string; badgeClass: string }
> = {
  direct: {
    label: "Direct / Web",
    badgeClass: "border-white/15 text-white/65",
  },
  whatsapp: {
    label: "WhatsApp",
    badgeClass: "border-emerald-400/35 bg-emerald-500/10 text-emerald-200",
  },
  sales_dealer: {
    label: "Sales Dealer",
    badgeClass: "border-[#eaff00]/50 bg-[#eaff00]/15 text-[#eaff00]",
  },
  repeat: {
    label: "Pelanggan Berulang",
    badgeClass: "border-sky-400/35 bg-sky-500/10 text-sky-200",
  },
};

export default function BookingsPanel({
  permissions,
  services,
  prefillDraft,
  onClearPrefill,
  initialBookingId,
  onClearInitialBooking,
  onOpenCheckIn,
}: BookingsPanelProps) {
  const canWrite = permissions.includes("bookings:write");
  const canReadCustomers = permissions.includes("customers:read");
  const hidePii = !canReadCustomers;

  const listReqRef = useRef(0);
  const detailReqRef = useRef(0);
  const activeSelectedIdRef = useRef<string | null>(null);

  const [subTab, setSubTab] = useState<SubTab>(
    canWrite && canReadCustomers ? "pending" : "calendar",
  );
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [calendarItems, setCalendarItems] = useState<CalendarItem[]>([]);
  const [calFrom, setCalFrom] = useState(() => todayWibDateInput());
  const [calTo, setCalTo] = useState(() =>
    addDaysWibDateInput(todayWibDateInput(), 6),
  );
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(
    initialBookingId || null,
  );
  const [detail, setDetail] = useState<BookingDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);

  // Transition form state
  const [confirmedDate, setConfirmedDate] = useState("");
  const [confirmedTime, setConfirmedTime] = useState("09:00");
  const [estimatedEndDate, setEstimatedEndDate] = useState("");
  const [estimatedEndTime, setEstimatedEndTime] = useState("17:00");
  const [linkCustomerId, setLinkCustomerId] = useState("");
  const [linkVehicleId, setLinkVehicleId] = useState("");
  const [staffNotes, setStaffNotes] = useState("");
  const [editReferralChannel, setEditReferralChannel] =
    useState<ReferralChannel>("direct");
  const [editPickupRequested, setEditPickupRequested] = useState(false);
  const [editDeliveryRequested, setEditDeliveryRequested] = useState(false);
  const [editPickupNotes, setEditPickupNotes] = useState("");
  const [transitioning, setTransitioning] = useState(false);
  const [conflictAlert, setConflictAlert] = useState<string | null>(null);

  // Contact log form state
  const [contactChannel, setContactChannel] = useState<
    "whatsapp" | "phone" | "in_person"
  >("whatsapp");
  const [contactOutcome, setContactOutcome] = useState("");
  const [contactNotes, setContactNotes] = useState("");
  const [loggingContact, setLoggingContact] = useState(false);

  // Walk-in drawer state
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [walkInFromDraft, setWalkInFromDraft] = useState(false);
  const [walkInMode, setWalkInMode] = useState<"new" | "existing">("new");
  const [wiCustomerId, setWiCustomerId] = useState("");
  const [wiVehicleId, setWiVehicleId] = useState("");
  const [wiFullName, setWiFullName] = useState("");
  const [wiPhone, setWiPhone] = useState("");
  const [wiEmail, setWiEmail] = useState("");
  const [wiPlate, setWiPlate] = useState("");
  const [wiMakeModel, setWiMakeModel] = useState("");
  const [wiColor, setWiColor] = useState("");
  const [wiServiceName, setWiServiceName] = useState(
    services[0]?.name || "Premium Wash",
  );
  const [wiStartDate, setWiStartDate] = useState(() => todayWibDateInput());
  const [wiStartTime, setWiStartTime] = useState("09:00");
  const [wiEndDate, setWiEndDate] = useState(() => todayWibDateInput());
  const [wiEndTime, setWiEndTime] = useState("12:00");
  const [wiNotes, setWiNotes] = useState("");
  const [wiReferralChannel, setWiReferralChannel] =
    useState<ReferralChannel>("whatsapp");
  const [wiPickupRequested, setWiPickupRequested] = useState(false);
  const [wiDeliveryRequested, setWiDeliveryRequested] = useState(false);
  const [wiPickupNotes, setWiPickupNotes] = useState("");
  const [wiConfirmReuse, setWiConfirmReuse] = useState(false);
  const [wiReusePrompt, setWiReusePrompt] = useState<string | null>(null);
  const [savingWalkIn, setSavingWalkIn] = useState(false);

  const loadBookingsAndCalendar = useCallback(async () => {
    const reqId = ++listReqRef.current;
    setLoading(true);
    try {
      if (subTab === "calendar") {
        const res = await osFetch<CalendarResponse>(
          `/api/os/calendar?from=${encodeURIComponent(calFrom)}&to=${encodeURIComponent(calTo)}`,
        );
        if (reqId !== listReqRef.current) return;
        setCalendarItems(res.items);
      } else {
        const query = subTab === "pending" ? "?status=pending" : "";
        const res = await osFetch<{ bookings: BookingItem[] }>(
          `/api/os/bookings${query}`,
        );
        if (reqId !== listReqRef.current) return;
        setBookings(res.bookings);
      }
    } catch (err) {
      if (reqId !== listReqRef.current) return;
      if (subTab === "calendar") {
        setCalendarItems([]);
      } else {
        setBookings([]);
      }
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat data booking workshop.",
      });
    } finally {
      if (reqId === listReqRef.current) {
        setLoading(false);
      }
    }
  }, [subTab, calFrom, calTo]);

  const loadLinkOptions = useCallback(async () => {
    if (!canReadCustomers) return;
    try {
      const [custRes, vehRes] = await Promise.all([
        osFetch<{ customers: CustomerItem[] }>("/api/os/customers"),
        osFetch<{ vehicles: VehicleItem[] }>("/api/os/vehicles"),
      ]);
      setCustomers(custRes.customers);
      setVehicles(vehRes.vehicles);
    } catch {
      // Non-blocking: booking queue remains usable without linking lists.
    }
  }, [canReadCustomers]);

  const loadBookingDetail = useCallback(async (id: string) => {
    const reqId = ++detailReqRef.current;
    setDetailLoading(true);
    setConflictAlert(null);
    try {
      const res = await osFetch<BookingDetailResponse>(
        `/api/os/bookings/${encodeURIComponent(id)}`,
      );
      if (
        reqId !== detailReqRef.current ||
        activeSelectedIdRef.current !== id
      ) {
        return;
      }
      setDetail(res);
      const startParts = isoToWibInputParts(
        res.booking.confirmed_start_at || res.booking.preferred_start_at,
      );
      const endParts = res.booking.estimated_end_at
        ? isoToWibInputParts(res.booking.estimated_end_at)
        : { date: startParts.date, time: "17:00" };
      setConfirmedDate(startParts.date);
      setConfirmedTime(startParts.time);
      setEstimatedEndDate(endParts.date);
      setEstimatedEndTime(endParts.time);
      setLinkCustomerId(res.booking.customer_id || "");
      setLinkVehicleId(res.booking.vehicle_id || "");
      setStaffNotes(res.booking.staff_notes || "");
      setEditReferralChannel(res.booking.referral_channel || "direct");
      setEditPickupRequested(Boolean(res.booking.pickup_requested));
      setEditDeliveryRequested(Boolean(res.booking.delivery_requested));
      setEditPickupNotes(res.booking.pickup_notes || "");
    } catch (err) {
      if (
        reqId !== detailReqRef.current ||
        activeSelectedIdRef.current !== id
      ) {
        return;
      }
      setDetail(null);
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat detail booking.",
      });
    } finally {
      if (reqId === detailReqRef.current) {
        setDetailLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadBookingsAndCalendar();
  }, [loadBookingsAndCalendar]);

  useEffect(() => {
    void loadLinkOptions();
  }, [loadLinkOptions]);

  useEffect(() => {
    activeSelectedIdRef.current = selectedId;
    setDetail(null);
    setConflictAlert(null);
    if (selectedId) {
      void loadBookingDetail(selectedId);
    }
  }, [selectedId, loadBookingDetail]);

  useEffect(() => {
    if (!initialBookingId) return;
    setSubTab("all");
    setSelectedId(initialBookingId);
    onClearInitialBooking?.();
  }, [initialBookingId, onClearInitialBooking]);

  useEffect(() => {
    if (!prefillDraft || !canWrite) return;
    setShowWalkIn(true);
    setWalkInFromDraft(true);
    setWalkInMode("new");
    if (prefillDraft.customerName) setWiFullName(prefillDraft.customerName);
    if (prefillDraft.phone) setWiPhone(prefillDraft.phone);
    if (prefillDraft.email) setWiEmail(prefillDraft.email);
    if (prefillDraft.plateNumber) setWiPlate(prefillDraft.plateNumber);
    if (prefillDraft.makeModel) setWiMakeModel(prefillDraft.makeModel);
    if (prefillDraft.color) setWiColor(prefillDraft.color);
    if (prefillDraft.serviceName) setWiServiceName(prefillDraft.serviceName);
    if (prefillDraft.startDate) setWiStartDate(prefillDraft.startDate);
    if (prefillDraft.startTime) setWiStartTime(prefillDraft.startTime);
    if (prefillDraft.estimatedEndDate) {
      setWiEndDate(prefillDraft.estimatedEndDate);
    }
    if (prefillDraft.estimatedEndTime) {
      setWiEndTime(prefillDraft.estimatedEndTime);
    }
    if (prefillDraft.staffNotes) setWiNotes(prefillDraft.staffNotes);
    if (prefillDraft.referralChannel) {
      setWiReferralChannel(prefillDraft.referralChannel);
    }
    if (prefillDraft.pickupRequested !== undefined) {
      setWiPickupRequested(prefillDraft.pickupRequested);
    }
    if (prefillDraft.deliveryRequested !== undefined) {
      setWiDeliveryRequested(prefillDraft.deliveryRequested);
    }
    if (prefillDraft.pickupNotes) setWiPickupNotes(prefillDraft.pickupNotes);
  }, [prefillDraft, canWrite]);

  async function handleTransition(
    action: "confirm" | "decline" | "reschedule" | "cancel",
  ) {
    if (!detail) return;
    const mutatedId = detail.booking.id;
    setBanner(null);
    setConflictAlert(null);
    setTransitioning(true);
    try {
      await osFetch<{ booking: BookingItem }>(
        `/api/os/bookings/${encodeURIComponent(mutatedId)}/transition`,
        {
          method: "POST",
          body: JSON.stringify({
            action,
            expectedVersion: detail.booking.version,
            ...(action === "confirm" || action === "reschedule"
              ? {
                  confirmedDate,
                  confirmedTime,
                  estimatedEndDate,
                  estimatedEndTime,
                }
              : {}),
            customerId: linkCustomerId || null,
            vehicleId: linkVehicleId || null,
            staffNotes,
            referralChannel: editReferralChannel,
            pickupRequested: editPickupRequested,
            deliveryRequested: editDeliveryRequested,
            pickupNotes: editPickupNotes,
          }),
        },
      );
      setBanner({
        kind: "success",
        text: `Status booking ${detail.booking.reference_code} berhasil diperbarui (${action}).`,
      });
      await Promise.all([
        activeSelectedIdRef.current === mutatedId
          ? loadBookingDetail(mutatedId)
          : Promise.resolve(),
        loadBookingsAndCalendar(),
      ]);
    } catch (err) {
      if (activeSelectedIdRef.current !== mutatedId) return;
      if (err instanceof OsApiError && err.code === "VERSION_CONFLICT") {
        setConflictAlert(err.message);
      } else {
        setBanner({
          kind: "error",
          text:
            err instanceof OsApiError
              ? err.message
              : "Gagal mengubah status booking.",
        });
      }
    } finally {
      setTransitioning(false);
    }
  }

  async function handleLogContact(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!detail) return;
    const mutatedId = detail.booking.id;
    setBanner(null);
    setLoggingContact(true);
    try {
      await osFetch(
        `/api/os/bookings/${encodeURIComponent(mutatedId)}/contacts`,
        {
          method: "POST",
          body: JSON.stringify({
            channel: contactChannel,
            outcome: contactOutcome.trim(),
            notes: contactNotes.trim() || undefined,
          }),
        },
      );
      setContactOutcome("");
      setContactNotes("");
      setBanner({
        kind: "success",
        text: "Hasil kontak manual dicatat. Status booking tetap tidak berubah hingga staf mengonfirmasi.",
      });
      if (activeSelectedIdRef.current === mutatedId) {
        await loadBookingDetail(mutatedId);
      }
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mencatat hasil kontak.",
      });
    } finally {
      setLoggingContact(false);
    }
  }

  async function handleCreateWalkIn(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setBanner(null);
    setWiReusePrompt(null);
    setSavingWalkIn(true);
    try {
      const manualPickupNotes = resolveManualPickupNotes(
        wiPickupRequested,
        wiDeliveryRequested,
        wiPickupNotes,
      );
      const payload =
        walkInMode === "existing"
          ? {
              customerId: wiCustomerId,
              vehicleId: wiVehicleId || undefined,
              serviceName: wiServiceName,
              startDate: wiStartDate,
              startTime: wiStartTime,
              estimatedEndDate: wiEndDate,
              estimatedEndTime: wiEndTime,
              staffNotes: wiNotes.trim() || undefined,
              referralChannel: wiReferralChannel,
              pickupRequested: wiPickupRequested,
              deliveryRequested: wiDeliveryRequested,
              pickupNotes: manualPickupNotes,
            }
          : {
              customer: {
                fullName: wiFullName.trim(),
                phone: wiPhone.trim(),
                email: wiEmail.trim() || undefined,
              },
              vehicle: wiPlate.trim()
                ? {
                    plateNumber: wiPlate.trim(),
                    makeModel: wiMakeModel.trim(),
                    color: wiColor.trim() || undefined,
                  }
                : undefined,
              confirmReuseCustomer: wiConfirmReuse,
              serviceName: wiServiceName,
              startDate: wiStartDate,
              startTime: wiStartTime,
              estimatedEndDate: wiEndDate,
              estimatedEndTime: wiEndTime,
              staffNotes: wiNotes.trim() || undefined,
              referralChannel: wiReferralChannel,
              pickupRequested: wiPickupRequested,
              deliveryRequested: wiDeliveryRequested,
              pickupNotes: manualPickupNotes,
            };

      const res = await osFetch<{ booking: BookingItem }>(
        "/api/os/bookings/walk-in",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      );
      setShowWalkIn(false);
      setWalkInFromDraft(false);
      onClearPrefill?.();
      setWiFullName("");
      setWiPhone("");
      setWiEmail("");
      setWiPlate("");
      setWiMakeModel("");
      setWiColor("");
      setWiNotes("");
      setWiReferralChannel("whatsapp");
      setWiPickupRequested(false);
      setWiDeliveryRequested(false);
      setWiPickupNotes("");
      setWiConfirmReuse(false);
      setWiReusePrompt(null);
      setBanner({
        kind: "success",
        text: `Booking manual ${res.booking.reference_code} berhasil disimpan.`,
      });
      await Promise.all([loadBookingsAndCalendar(), loadLinkOptions()]);
      setSelectedId(res.booking.id);
    } catch (err) {
      if (
        err instanceof OsApiError &&
        err.code === "PHONE_EXISTS_CONFIRM_REUSE"
      ) {
        setWiReusePrompt(err.message);
      } else {
        setBanner({
          kind: "error",
          text:
            err instanceof OsApiError
              ? err.message
              : "Gagal menyimpan booking walk-in.",
        });
      }
    } finally {
      setSavingWalkIn(false);
    }
  }

  const activeRows: Array<BookingItem | CalendarItem> =
    subTab === "calendar" ? calendarItems : bookings;
  const availableVehiclesForLink = linkCustomerId
    ? vehicles.filter((v) => v.customer_id === linkCustomerId)
    : vehicles;
  const walkInVehicles = wiCustomerId
    ? vehicles.filter((v) => v.customer_id === wiCustomerId)
    : [];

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
              Booking, Antrean &amp; Kalender Workshop
            </h2>
            <p className="mt-[0.25rem] text-[0.875rem] text-white/65">
              Konfirmasi dilakukan manual oleh staf setelah memeriksa kapasitas
              kalender workshop.
            </p>
          </div>
          <div className="flex flex-wrap gap-[0.5rem]">
            <button
              type="button"
              onClick={() => void loadBookingsAndCalendar()}
              className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.4375rem] text-[0.875rem] text-white/85 hover:border-[#eaff00] hover:text-[#eaff00]"
            >
              Muat Ulang
            </button>
            {canWrite ? (
              <button
                type="button"
                onClick={() => setShowWalkIn((v) => !v)}
                className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1rem] py-[0.4688rem] text-[0.875rem] font-semibold text-black hover:bg-[#f4ff5c]"
              >
                {showWalkIn ? "Tutup Form Booking" : "+ Input Booking Manual"}
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-[1rem] flex flex-wrap gap-[0.5rem]">
          {canReadCustomers ? (
            <button
              type="button"
              onClick={() => setSubTab("pending")}
              className={`cursor-pointer rounded-[0.25rem] px-[0.875rem] py-[0.4375rem] text-[0.875rem] font-medium ${
                subTab === "pending"
                  ? "bg-[#eaff00] font-semibold text-black"
                  : "border border-white/15 bg-[#18181c] text-white/80 hover:border-white/30"
              }`}
            >
              Antrean Pending
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setSubTab("all")}
            className={`cursor-pointer rounded-[0.25rem] px-[0.875rem] py-[0.4375rem] text-[0.875rem] font-medium ${
              subTab === "all"
                ? "bg-[#eaff00] font-semibold text-black"
                : "border border-white/15 bg-[#18181c] text-white/80 hover:border-white/30"
            }`}
          >
            {hidePii ? "Jadwal Dikonfirmasi" : "Semua Booking"}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("calendar")}
            className={`cursor-pointer rounded-[0.25rem] px-[0.875rem] py-[0.4375rem] text-[0.875rem] font-medium ${
              subTab === "calendar"
                ? "bg-[#eaff00] font-semibold text-black"
                : "border border-white/15 bg-[#18181c] text-white/80 hover:border-white/30"
            }`}
          >
            Kalender Workshop
          </button>
        </div>

        {subTab === "calendar" ? (
          <div className="mt-[1rem] space-y-[0.75rem]">
            <div className="rounded-[0.3125rem] border border-amber-400/30 bg-amber-500/10 px-[0.875rem] py-[0.5937rem] text-[0.875rem] text-amber-100">
              Cek kapasitas bay secara manual sebelum konfirmasi. Kalender
              menampilkan pekerjaan lintas hari dan indikator bentrok sebagai
              peringatan visual saja (bukan pemblokiran otomatis).
            </div>
            <div className="flex flex-wrap items-end gap-[0.75rem]">
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/70">
                  Dari Tanggal (WIB)
                </span>
                <input
                  type="date"
                  value={calFrom}
                  onChange={(e) => setCalFrom(e.target.value)}
                  className="pw-input"
                />
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/70">
                  Sampai Tanggal (WIB)
                </span>
                <input
                  type="date"
                  value={calTo}
                  onChange={(e) => setCalTo(e.target.value)}
                  className="pw-input"
                />
              </label>
            </div>
          </div>
        ) : null}

        {showWalkIn && canWrite ? (
          <form
            onSubmit={handleCreateWalkIn}
            className="mt-[1.25rem] space-y-[0.875rem] rounded-[0.375rem] border border-[#eaff00]/30 bg-[#18181c] p-[1.125rem]"
          >
            <div className="flex flex-wrap items-center justify-between gap-[0.625rem]">
              <div>
                <h3 className="text-[1.0625rem] font-semibold text-white">
                  Input Booking Manual
                </h3>
                <p className="mt-[0.125rem] text-[0.8125rem] text-white/65">
                  Semua perawatan wajib booking (WA / Telepon / Sales Dealer /
                  Walk-in)
                </p>
              </div>
              <div className="flex gap-[0.375rem]">
                <button
                  type="button"
                  onClick={() => setWalkInMode("new")}
                  className={`cursor-pointer rounded-[0.2187rem] px-[0.625rem] py-[0.2813rem] text-[0.8125rem] ${
                    walkInMode === "new"
                      ? "bg-[#eaff00] font-semibold text-black"
                      : "border border-white/15 text-white/75"
                  }`}
                >
                  Data Baru / Cari WA
                </button>
                <button
                  type="button"
                  onClick={() => setWalkInMode("existing")}
                  className={`cursor-pointer rounded-[0.2187rem] px-[0.625rem] py-[0.2813rem] text-[0.8125rem] ${
                    walkInMode === "existing"
                      ? "bg-[#eaff00] font-semibold text-black"
                      : "border border-white/15 text-white/75"
                  }`}
                >
                  Pilih Pelanggan
                </button>
              </div>
            </div>

            {walkInFromDraft ? (
              <div className="rounded-[0.2813rem] border border-sky-400/35 bg-sky-500/10 px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-sky-100">
                Draft diisi otomatis oleh asisten. Periksa kapasitas kalender
                secara manual sebelum menyimpan.
              </div>
            ) : null}

            {walkInMode === "existing" ? (
              <div className="grid gap-[0.75rem] md:grid-cols-2">
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">
                    Pelanggan *
                  </span>
                  <select
                    required
                    value={wiCustomerId}
                    onChange={(e) => {
                      setWiCustomerId(e.target.value);
                      setWiVehicleId("");
                    }}
                    className="pw-input"
                  >
                    <option value="">Pilih pelanggan</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} ({c.phone_display})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">
                    Kendaraan
                  </span>
                  <select
                    value={wiVehicleId}
                    onChange={(e) => setWiVehicleId(e.target.value)}
                    className="pw-input"
                  >
                    <option value="">Tanpa / belum dipilih</option>
                    {walkInVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate_number} — {v.make_model}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <div className="grid gap-[0.75rem] md:grid-cols-3">
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">
                    Nama Pelanggan *
                  </span>
                  <input
                    type="text"
                    required
                    value={wiFullName}
                    onChange={(e) => setWiFullName(e.target.value)}
                    className="pw-input"
                  />
                </label>
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">
                    Nomor WA / Telepon *
                  </span>
                  <input
                    type="tel"
                    required
                    value={wiPhone}
                    onChange={(e) => setWiPhone(e.target.value)}
                    placeholder="08xx-xxxx-xxxx"
                    className="pw-input"
                  />
                </label>
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">
                    Email (opsional)
                  </span>
                  <input
                    type="email"
                    value={wiEmail}
                    onChange={(e) => setWiEmail(e.target.value)}
                    className="pw-input"
                  />
                </label>
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">
                    Plat Nomor (opsional)
                  </span>
                  <input
                    type="text"
                    value={wiPlate}
                    onChange={(e) => setWiPlate(e.target.value)}
                    placeholder="AG 1234 XY"
                    className="pw-input"
                  />
                </label>
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">
                    Merek &amp; Model
                  </span>
                  <input
                    type="text"
                    required={Boolean(wiPlate.trim())}
                    value={wiMakeModel}
                    onChange={(e) => setWiMakeModel(e.target.value)}
                    placeholder="Innova Zenix"
                    className="pw-input"
                  />
                </label>
                <label className="grid gap-[0.25rem]">
                  <span className="text-[0.8125rem] text-white/75">Warna</span>
                  <input
                    type="text"
                    value={wiColor}
                    onChange={(e) => setWiColor(e.target.value)}
                    placeholder="Hitam"
                    className="pw-input"
                  />
                </label>
              </div>
            )}

            <div className="grid gap-[0.75rem] md:grid-cols-2 lg:grid-cols-5">
              <label className="grid gap-[0.25rem] lg:col-span-1">
                <span className="text-[0.8125rem] text-white/75">
                  Layanan *
                </span>
                <select
                  value={wiServiceName}
                  onChange={(e) => setWiServiceName(e.target.value)}
                  className="pw-input"
                >
                  {services.map((svc) => (
                    <option key={svc.id} value={svc.name}>
                      {svc.name}
                    </option>
                  ))}
                  {services.length === 0 ? (
                    <option value="Premium Wash">Premium Wash</option>
                  ) : null}
                </select>
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Tgl Mulai *
                </span>
                <input
                  type="date"
                  required
                  value={wiStartDate}
                  onChange={(e) => setWiStartDate(e.target.value)}
                  className="pw-input"
                />
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Jam Mulai *
                </span>
                <input
                  type="time"
                  required
                  value={wiStartTime}
                  onChange={(e) => setWiStartTime(e.target.value)}
                  className="pw-input"
                />
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Est. Selesai Tgl *
                </span>
                <input
                  type="date"
                  required
                  value={wiEndDate}
                  onChange={(e) => setWiEndDate(e.target.value)}
                  className="pw-input"
                />
              </label>
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Est. Selesai Jam *
                </span>
                <input
                  type="time"
                  required
                  value={wiEndTime}
                  onChange={(e) => setWiEndTime(e.target.value)}
                  className="pw-input"
                />
              </label>
            </div>

            <div className="grid gap-[0.75rem] md:grid-cols-2">
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Sumber Info / Kanal
                </span>
                <select
                  value={wiReferralChannel}
                  onChange={(e) =>
                    setWiReferralChannel(e.target.value as ReferralChannel)
                  }
                  className="pw-input"
                >
                  <option value="whatsapp">WhatsApp</option>
                  <option value="sales_dealer">Sales Dealer</option>
                  <option value="repeat">Pelanggan Berulang</option>
                  <option value="direct">Direct / Web</option>
                </select>
              </label>
              <div className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Permintaan Pick-up / Antar (Manual · D31)
                </span>
                <div className="flex flex-wrap items-center gap-[0.875rem] rounded-[0.2813rem] border border-white/15 bg-[#121215] px-[0.75rem] py-[0.5rem] text-[0.8125rem] text-white/85">
                  <label className="flex cursor-pointer items-center gap-[0.375rem]">
                    <input
                      type="checkbox"
                      checked={wiPickupRequested}
                      onChange={(e) => setWiPickupRequested(e.target.checked)}
                      className="h-[0.9375rem] w-[0.9375rem] accent-[#eaff00]"
                    />
                    <span>Pick-up</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-[0.375rem]">
                    <input
                      type="checkbox"
                      checked={wiDeliveryRequested}
                      onChange={(e) => setWiDeliveryRequested(e.target.checked)}
                      className="h-[0.9375rem] w-[0.9375rem] accent-[#eaff00]"
                    />
                    <span>Antar Selesai</span>
                  </label>
                </div>
              </div>
            </div>

            {wiPickupRequested || wiDeliveryRequested ? (
              <label className="grid gap-[0.25rem]">
                <span className="text-[0.8125rem] text-white/75">
                  Catatan Lokasi Jemput/Antar (maks. 500 karakter — konfirmasi
                  manual staf)
                </span>
                <input
                  type="text"
                  maxLength={500}
                  value={wiPickupNotes}
                  onChange={(e) => setWiPickupNotes(e.target.value)}
                  placeholder="Area atau patokan jemput/antar (tanpa dispatch otomatis)"
                  className="pw-input"
                />
              </label>
            ) : null}

            <label className="grid gap-[0.25rem]">
              <span className="text-[0.8125rem] text-white/75">
                Catatan Staf
              </span>
              <input
                type="text"
                value={wiNotes}
                onChange={(e) => setWiNotes(e.target.value)}
                placeholder="Catatan kondisi atau hasil cek bay manual"
                className="pw-input"
              />
            </label>

            {wiReusePrompt ? (
              <div
                role="alert"
                className="space-y-[0.5rem] rounded-[0.2813rem] border border-amber-400/50 bg-amber-500/15 p-[0.75rem] text-[0.8125rem] text-amber-100"
              >
                <p>{wiReusePrompt}</p>
                <label className="flex cursor-pointer items-center gap-[0.4375rem] font-semibold text-white">
                  <input
                    type="checkbox"
                    checked={wiConfirmReuse}
                    onChange={(e) => setWiConfirmReuse(e.target.checked)}
                    className="h-[1rem] w-[1rem] accent-[#eaff00]"
                  />
                  Ya, gunakan pelanggan terdaftar ini (nama lama tidak diubah)
                </label>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-[0.625rem]">
              <button
                type="submit"
                disabled={savingWalkIn}
                className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1.125rem] py-[0.5313rem] text-[0.875rem] font-semibold text-black hover:bg-[#f4ff5c] disabled:opacity-60"
              >
                {savingWalkIn ? "Menyimpan..." : "Simpan Booking Manual"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowWalkIn(false);
                  setWalkInFromDraft(false);
                  onClearPrefill?.();
                }}
                className="cursor-pointer rounded-[0.2813rem] border border-white/20 px-[1rem] py-[0.5313rem] text-[0.875rem] text-white"
              >
                Batal
              </button>
            </div>
          </form>
        ) : null}
      </section>

      <div className="grid gap-[1.25rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
          <h3 className="text-[1.0312rem] font-semibold text-white">
            {subTab === "calendar"
              ? `Jadwal Kalender (${activeRows.length})`
              : subTab === "pending"
                ? `Antrean Pending (${activeRows.length})`
                : `Semua Booking (${activeRows.length})`}
          </h3>
          {loading ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Memuat daftar booking...
            </p>
          ) : activeRows.length === 0 ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Tidak ada booking pada tampilan ini.
            </p>
          ) : (
            <ul className="mt-[0.875rem] space-y-[0.5625rem]">
              {activeRows.map((item) => {
                const statusInfo = STATUS_META[item.status];
                const isSelected = item.id === selectedId;
                const calItem =
                  "isMultiDay" in item ? (item as CalendarItem) : null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full cursor-pointer rounded-[0.3438rem] border p-[0.8125rem] text-left transition ${
                        isSelected
                          ? "border-[#eaff00] bg-[#eaff00]/10"
                          : "border-white/10 bg-[#18181c] hover:border-white/30"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-[0.375rem]">
                        <span className="font-mono text-[0.8125rem] text-[#eaff00]">
                          {item.reference_code}
                        </span>
                        <span
                          className={`rounded-[0.1875rem] px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] uppercase ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                      </div>
                      <div className="mt-[0.25rem] text-[1rem] font-semibold text-white">
                        {item.service_name}
                        {item.plate_number ? ` · ${item.plate_number}` : ""}
                      </div>
                      {!hidePii ? (
                        <div className="mt-[0.125rem] text-[0.8125rem] text-white/75">
                          {item.customer_name || item.guest_name || "Tamu"}
                          {item.customer_phone || item.guest_phone
                            ? ` · ${item.customer_phone || item.guest_phone}`
                            : ""}
                        </div>
                      ) : null}
                      <div className="mt-[0.2813rem] text-[0.8125rem] text-white/65">
                        {formatWibDisplay(
                          item.confirmed_start_at || item.preferred_start_at,
                        )}
                        {item.estimated_end_at
                          ? ` → ${formatWibDisplay(item.estimated_end_at)}`
                          : ""}
                      </div>
                      <div className="mt-[0.3125rem] flex flex-wrap gap-[0.3125rem]">
                        <span className="rounded-[0.1563rem] border border-white/15 px-[0.375rem] py-[0.0937rem] font-mono text-[0.75rem] text-white/65 uppercase">
                          {item.source === "walk_in"
                            ? "Input Staf"
                            : "Web Guest"}
                        </span>
                        {item.referral_channel ? (
                          <span
                            className={`rounded-[0.1563rem] border px-[0.375rem] py-[0.0937rem] font-mono text-[0.75rem] uppercase ${REFERRAL_META[item.referral_channel].badgeClass}`}
                          >
                            {REFERRAL_META[item.referral_channel].label}
                          </span>
                        ) : null}
                        {item.pickup_requested ? (
                          <span className="rounded-[0.1563rem] border border-cyan-400/40 bg-cyan-500/15 px-[0.375rem] py-[0.0937rem] font-mono text-[0.75rem] text-cyan-200 uppercase">
                            Pick-up
                          </span>
                        ) : null}
                        {item.delivery_requested ? (
                          <span className="rounded-[0.1563rem] border border-indigo-400/40 bg-indigo-500/15 px-[0.375rem] py-[0.0937rem] font-mono text-[0.75rem] text-indigo-200 uppercase">
                            Antar
                          </span>
                        ) : null}
                        {calItem?.isMultiDay ? (
                          <span className="rounded-[0.1563rem] border border-purple-400/40 bg-purple-500/15 px-[0.375rem] py-[0.0937rem] font-mono text-[0.75rem] text-purple-200 uppercase">
                            Multi-hari
                          </span>
                        ) : null}
                        {calItem && calItem.overlapCount > 0 ? (
                          <span className="rounded-[0.1563rem] border border-amber-400/40 bg-amber-500/15 px-[0.375rem] py-[0.0937rem] font-mono text-[0.75rem] text-amber-200">
                            Bentrok {calItem.overlapCount} jadwal — cek manual
                          </span>
                        ) : null}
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
              Pilih salah satu booking untuk melihat detail, mencatat kontak WA
              manual, dan melakukan konfirmasi atau penjadwalan ulang.
            </p>
          ) : detailLoading || !detail ? (
            <p className="text-[0.9375rem] text-white/60">
              Memuat detail booking...
            </p>
          ) : (
            <div className="space-y-[1.25rem]">
              <div className="flex flex-wrap items-start justify-between gap-[0.625rem]">
                <div>
                  <span className="font-mono text-[0.8125rem] text-[#eaff00]">
                    {detail.booking.reference_code} · v{detail.booking.version}
                  </span>
                  <h3 className="mt-[0.1875rem] text-[1.25rem] font-semibold text-white">
                    {detail.booking.service_name}
                  </h3>
                  <p className="mt-[0.125rem] text-[0.875rem] text-white/70">
                    {detail.booking.plate_number
                      ? `${detail.booking.plate_number} — ${detail.booking.make_model || ""}`
                      : "Kendaraan belum ditautkan"}
                  </p>
                </div>
                <span
                  className={`rounded-[0.2187rem] px-[0.5625rem] py-[0.1875rem] font-mono text-[0.75rem] uppercase ${STATUS_META[detail.booking.status].badgeClass}`}
                >
                  {STATUS_META[detail.booking.status].label}
                </span>
              </div>

              {conflictAlert ? (
                <div
                  role="alert"
                  className="rounded-[0.3125rem] border border-amber-400/50 bg-amber-500/15 p-[0.8125rem] text-[0.875rem] text-amber-100"
                >
                  <strong className="block font-semibold">
                    Konflik Pembaruan (409)
                  </strong>
                  <span>{conflictAlert}</span>
                  <button
                    type="button"
                    onClick={() => void loadBookingDetail(detail.booking.id)}
                    className="mt-[0.5rem] block cursor-pointer rounded-[0.2187rem] bg-amber-300 px-[0.6875rem] py-[0.2813rem] text-[0.8125rem] font-semibold text-black"
                  >
                    Muat Ulang Data Terbaru
                  </button>
                </div>
              ) : null}

              <div className="grid gap-[0.625rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.875rem] text-[0.875rem] sm:grid-cols-2">
                <div>
                  <span className="block text-[0.75rem] text-white/55 uppercase">
                    Preferensi Diminta (WIB)
                  </span>
                  <span className="mt-[0.125rem] block font-medium text-white">
                    {formatWibDisplay(detail.booking.preferred_start_at)}
                  </span>
                </div>
                <div>
                  <span className="block text-[0.75rem] text-white/55 uppercase">
                    Jadwal Terkonfirmasi (WIB)
                  </span>
                  <span className="mt-[0.125rem] block font-medium text-white">
                    {detail.booking.confirmed_start_at
                      ? `${formatWibDisplay(detail.booking.confirmed_start_at)}${
                          detail.booking.estimated_end_at
                            ? ` → ${formatWibDisplay(detail.booking.estimated_end_at)}`
                            : ""
                        }`
                      : "Belum dikonfirmasi"}
                  </span>
                </div>
                {detail.booking.guest_notes ? (
                  <div className="sm:col-span-2">
                    <span className="block text-[0.75rem] text-white/55 uppercase">
                      Catatan Tamu
                    </span>
                    <span className="mt-[0.125rem] block text-white/85">
                      {detail.booking.guest_notes}
                    </span>
                  </div>
                ) : null}
                <div>
                  <span className="block text-[0.75rem] text-white/55 uppercase">
                    Sumber Info / Kanal
                  </span>
                  <span
                    className={`mt-[0.1875rem] inline-block rounded-[0.1563rem] border px-[0.4063rem] py-[0.0937rem] font-mono text-[0.75rem] uppercase ${REFERRAL_META[detail.booking.referral_channel].badgeClass}`}
                  >
                    {REFERRAL_META[detail.booking.referral_channel].label}
                  </span>
                </div>
                <div>
                  <span className="block text-[0.75rem] text-white/55 uppercase">
                    Opsi Pick-up / Antar (Konfirmasi Manual)
                  </span>
                  <div className="mt-[0.1875rem] flex flex-wrap gap-[0.3125rem]">
                    {detail.booking.pickup_requested ? (
                      <span className="rounded-[0.1563rem] border border-cyan-400/40 bg-cyan-500/15 px-[0.4063rem] py-[0.0937rem] font-mono text-[0.75rem] text-cyan-200 uppercase">
                        Pick-up Diminta
                      </span>
                    ) : null}
                    {detail.booking.delivery_requested ? (
                      <span className="rounded-[0.1563rem] border border-indigo-400/40 bg-indigo-500/15 px-[0.4063rem] py-[0.0937rem] font-mono text-[0.75rem] text-indigo-200 uppercase">
                        Antar Diminta
                      </span>
                    ) : null}
                    {!detail.booking.pickup_requested &&
                    !detail.booking.delivery_requested ? (
                      <span className="text-[0.8125rem] text-white/65">
                        Tidak diminta
                      </span>
                    ) : null}
                  </div>
                </div>
                {!hidePii && detail.booking.pickup_notes ? (
                  <div className="sm:col-span-2">
                    <span className="block text-[0.75rem] text-white/55 uppercase">
                      Catatan Lokasi Jemput/Antar (Khusus Staf · D31)
                    </span>
                    <span className="mt-[0.125rem] block text-white/85">
                      {detail.booking.pickup_notes}
                    </span>
                  </div>
                ) : null}
              </div>

              {!hidePii && detail.whatsappLink ? (
                <div className="rounded-[0.375rem] border border-emerald-400/30 bg-emerald-500/10 p-[0.875rem]">
                  <div className="flex flex-wrap items-center justify-between gap-[0.625rem]">
                    <div>
                      <strong className="block text-[0.9375rem] text-emerald-100">
                        Kontak Manual WhatsApp
                      </strong>
                      <span className="text-[0.8125rem] text-emerald-100/80">
                        Membuka WA tidak otomatis mengonfirmasi jadwal (D16).
                      </span>
                    </div>
                    <a
                      href={detail.whatsappLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-[0.25rem] bg-emerald-400 px-[0.875rem] py-[0.4375rem] text-[0.875rem] font-semibold text-black hover:bg-emerald-300"
                    >
                      Buka WhatsApp
                    </a>
                  </div>
                  {detail.booking.customer_promo_opt_out ? (
                    <p className="mt-[0.5rem] text-[0.8125rem] font-semibold text-red-200">
                      Perhatian: pelanggan ini berstatus OPT-OUT promo. Gunakan
                      kontak hanya untuk konfirmasi booking aktif.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {canWrite ? (
                <div className="space-y-[0.75rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.9375rem]">
                  <h4 className="text-[1rem] font-semibold text-white">
                    Keputusan &amp; Jadwal Staf
                  </h4>
                  <div className="grid gap-[0.625rem] sm:grid-cols-2">
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Tgl Mulai (WIB)
                      </span>
                      <input
                        type="date"
                        value={confirmedDate}
                        onChange={(e) => setConfirmedDate(e.target.value)}
                        className="pw-input"
                      />
                    </label>
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Jam Mulai (WIB)
                      </span>
                      <input
                        type="time"
                        value={confirmedTime}
                        onChange={(e) => setConfirmedTime(e.target.value)}
                        className="pw-input"
                      />
                    </label>
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Est. Selesai Tgl (WIB)
                      </span>
                      <input
                        type="date"
                        value={estimatedEndDate}
                        onChange={(e) => setEstimatedEndDate(e.target.value)}
                        className="pw-input"
                      />
                    </label>
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Est. Selesai Jam (WIB)
                      </span>
                      <input
                        type="time"
                        value={estimatedEndTime}
                        onChange={(e) => setEstimatedEndTime(e.target.value)}
                        className="pw-input"
                      />
                    </label>
                    {canReadCustomers ? (
                      <>
                        <label className="grid gap-[0.2187rem]">
                          <span className="text-[0.8125rem] text-white/70">
                            Tautkan Pelanggan
                          </span>
                          <select
                            value={linkCustomerId}
                            onChange={(e) => {
                              setLinkCustomerId(e.target.value);
                              setLinkVehicleId("");
                            }}
                            className="pw-input"
                          >
                            <option value="">Belum ditautkan</option>
                            {customers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.full_name} ({c.phone_display})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-[0.2187rem]">
                          <span className="text-[0.8125rem] text-white/70">
                            Tautkan Kendaraan
                          </span>
                          <select
                            value={linkVehicleId}
                            onChange={(e) => setLinkVehicleId(e.target.value)}
                            className="pw-input"
                          >
                            <option value="">Belum ditautkan</option>
                            {availableVehiclesForLink.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.plate_number} — {v.make_model}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    ) : null}
                  </div>

                  <div className="grid gap-[0.625rem] sm:grid-cols-2">
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Sumber Info
                      </span>
                      <select
                        value={editReferralChannel}
                        onChange={(e) =>
                          setEditReferralChannel(
                            e.target.value as ReferralChannel,
                          )
                        }
                        className="pw-input"
                      >
                        <option value="direct">Direct / Web</option>
                        <option value="whatsapp">WhatsApp</option>
                        <option value="sales_dealer">Sales Dealer</option>
                        <option value="repeat">Pelanggan Berulang</option>
                      </select>
                    </label>
                    <div className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Flag Pick-up / Antar (Manual · D31)
                      </span>
                      <div className="flex flex-wrap items-center gap-[0.75rem] rounded-[0.2813rem] border border-white/15 bg-[#121215] px-[0.625rem] py-[0.4375rem] text-[0.8125rem] text-white/85">
                        <label className="flex cursor-pointer items-center gap-[0.3125rem]">
                          <input
                            type="checkbox"
                            checked={editPickupRequested}
                            onChange={(e) =>
                              setEditPickupRequested(e.target.checked)
                            }
                            className="h-[0.9062rem] w-[0.9062rem] accent-[#eaff00]"
                          />
                          <span>Pick-up</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-[0.3125rem]">
                          <input
                            type="checkbox"
                            checked={editDeliveryRequested}
                            onChange={(e) =>
                              setEditDeliveryRequested(e.target.checked)
                            }
                            className="h-[0.9062rem] w-[0.9062rem] accent-[#eaff00]"
                          />
                          <span>Antar</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {!hidePii ? (
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Catatan Lokasi Jemput/Antar (maks. 500 karakter)
                      </span>
                      <input
                        type="text"
                        maxLength={500}
                        value={editPickupNotes}
                        onChange={(e) => setEditPickupNotes(e.target.value)}
                        className="pw-input"
                        placeholder="Catatan area jemput/antar hasil konfirmasi manual staf"
                      />
                    </label>
                  ) : null}

                  <label className="grid gap-[0.2187rem]">
                    <span className="text-[0.8125rem] text-white/70">
                      Catatan Staf
                    </span>
                    <textarea
                      rows={2}
                      value={staffNotes}
                      onChange={(e) => setStaffNotes(e.target.value)}
                      className="pw-input"
                      placeholder="Hasil pengecekan kapasitas bay atau catatan reschedule"
                    />
                  </label>

                  <div className="flex flex-wrap gap-[0.5rem]">
                    {(detail.booking.status === "pending" ||
                      detail.booking.status === "rescheduled") && (
                      <button
                        type="button"
                        disabled={transitioning}
                        onClick={() => void handleTransition("confirm")}
                        className="cursor-pointer rounded-[0.25rem] bg-[#eaff00] px-[0.875rem] py-[0.4375rem] text-[0.8125rem] font-semibold text-black hover:bg-[#f4ff5c] disabled:opacity-60"
                      >
                        Konfirmasi Jadwal
                      </button>
                    )}
                    {(detail.booking.status === "pending" ||
                      detail.booking.status === "confirmed" ||
                      detail.booking.status === "rescheduled") && (
                      <button
                        type="button"
                        disabled={transitioning}
                        onClick={() => void handleTransition("reschedule")}
                        className="cursor-pointer rounded-[0.25rem] border border-sky-400/40 bg-sky-500/15 px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] text-sky-100 hover:bg-sky-500/25 disabled:opacity-60"
                      >
                        Reschedule
                      </button>
                    )}
                    {(detail.booking.status === "pending" ||
                      detail.booking.status === "rescheduled") && (
                      <button
                        type="button"
                        disabled={transitioning}
                        onClick={() => void handleTransition("decline")}
                        className="cursor-pointer rounded-[0.25rem] border border-red-400/40 bg-red-500/15 px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] text-red-100 hover:bg-red-500/25 disabled:opacity-60"
                      >
                        Tolak
                      </button>
                    )}
                    {(detail.booking.status === "pending" ||
                      detail.booking.status === "confirmed" ||
                      detail.booking.status === "rescheduled") && (
                      <button
                        type="button"
                        disabled={transitioning}
                        onClick={() => void handleTransition("cancel")}
                        className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] text-white/80 hover:border-white/50 disabled:opacity-60"
                      >
                        Batalkan
                      </button>
                    )}
                    {detail.booking.status === "confirmed" && onOpenCheckIn ? (
                      <button
                        type="button"
                        onClick={() => onOpenCheckIn(detail.booking.id)}
                        className="cursor-pointer rounded-[0.25rem] border border-[#eaff00]/50 px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] font-semibold text-[#eaff00] hover:bg-[#eaff00]/10"
                      >
                        Check-in &amp; Buat WO
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {canWrite ? (
                <div className="space-y-[0.75rem]">
                  <h4 className="text-[1rem] font-semibold text-white">
                    Log Kontak Manual ({detail.contactLogs.length})
                  </h4>
                  <form
                    onSubmit={handleLogContact}
                    className="grid gap-[0.625rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.875rem] sm:grid-cols-[14rem_1fr]"
                  >
                    <select
                      aria-label="Saluran kontak"
                      value={contactChannel}
                      onChange={(e) =>
                        setContactChannel(
                          e.target.value as "whatsapp" | "phone" | "in_person",
                        )
                      }
                      className="pw-input"
                    >
                      <option value="whatsapp">WhatsApp</option>
                      <option value="phone">Telepon</option>
                      <option value="in_person">Tatap Muka</option>
                    </select>
                    <input
                      type="text"
                      required
                      aria-label="Hasil kontak"
                      value={contactOutcome}
                      onChange={(e) => setContactOutcome(e.target.value)}
                      placeholder="Hasil kontak (mis. Setuju jam 10:00 WIB)"
                      className="pw-input"
                    />
                    <input
                      type="text"
                      aria-label="Catatan tambahan kontak"
                      value={contactNotes}
                      onChange={(e) => setContactNotes(e.target.value)}
                      placeholder="Catatan tambahan (opsional)"
                      className="pw-input sm:col-span-2"
                    />
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={loggingContact}
                        className="cursor-pointer rounded-[0.25rem] bg-white/15 px-[0.875rem] py-[0.4063rem] text-[0.8125rem] font-semibold text-white hover:bg-[#eaff00] hover:text-black disabled:opacity-60"
                      >
                        {loggingContact ? "Menyimpan..." : "Catat Hasil Kontak"}
                      </button>
                    </div>
                  </form>

                  {detail.contactLogs.length > 0 ? (
                    <ul className="space-y-[0.4375rem]">
                      {detail.contactLogs.map((log) => (
                        <li
                          key={log.id}
                          className="rounded-[0.3125rem] border border-white/10 bg-[#18181c] px-[0.75rem] py-[0.5625rem] text-[0.8125rem]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-[0.375rem]">
                            <span className="font-mono text-[0.75rem] text-[#eaff00] uppercase">
                              {log.channel}
                            </span>
                            <span className="font-mono text-[0.75rem] text-white/55">
                              {formatWibDisplay(log.created_at)}
                            </span>
                          </div>
                          <div className="mt-[0.1875rem] font-medium text-white">
                            {log.outcome}
                          </div>
                          {log.notes ? (
                            <div className="mt-[0.0937rem] text-white/70">
                              {log.notes}
                            </div>
                          ) : null}
                          <div className="mt-[0.1563rem] text-[0.75rem] text-white/50">
                            Oleh:{" "}
                            {log.actor_name ||
                              log.actor_email ||
                              log.actor_role}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
