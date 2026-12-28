import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Banner, type BannerMessage } from "./Banner";
import { Icon } from "./Icon";
import {
  type BookingContactLogItem,
  type BookingDetailResponse,
  type BookingItem,
  type CalendarItem,
  type CalendarResponse,
  type ContactChannel,
  type CustomerItem,
  OsApiError,
  type ReferralChannel,
  type ServiceItem,
  type VehicleItem,
  addDaysWibDateInput,
  canRescheduleBooking,
  formatWibDisplay,
  isoToWibInputParts,
  osFetch,
  resolveManualPickupNotes,
  todayWibDateInput,
} from "./api-client";
import {
  type BookingStart,
  matchesBookingSearch,
  scheduledAt,
  statuses,
} from "./bookings";
import { withContactLogged } from "./detail-forms";
import { CONTACT_CHANNEL_LABELS, REFERRAL_LABELS } from "./labels";

type SubTab = "pending" | "all" | "calendar";

interface Props {
  permissions: string[];
  /** Active services only. */
  services: ServiceItem[];
  search: string;
  start: BookingStart | null;
  onStartHandled: () => void;
  onOpenCheckIn: (bookingId: string) => void;
  onListLoaded: () => void;
  refreshKey: number;
  onRefreshAll: () => void;
}

function ReferralSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ReferralChannel;
  onChange: (value: ReferralChannel) => void;
}) {
  return (
    <label className="ov-field">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as ReferralChannel)}
      >
        {Object.entries(REFERRAL_LABELS).map(([channel, text]) => (
          <option key={channel} value={channel}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function InputField({
  label,
  value,
  onChange,
  wide,
  ...input
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  wide?: boolean;
} & Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "required" | "placeholder" | "maxLength"
>) {
  return (
    <label className={wide ? "ov-field ov-span-2" : "ov-field"}>
      <span>{label}</span>
      <input
        {...input}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function CheckRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="ov-check-row">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export function BookingsView({
  permissions,
  services,
  search,
  start,
  onStartHandled,
  onOpenCheckIn,
  onListLoaded,
  refreshKey,
  onRefreshAll,
}: Props) {
  const canWrite = permissions.includes("bookings:write");
  const canReadCustomers = permissions.includes("customers:read");
  const canCheckIn = permissions.includes("work_orders:checkin");
  const hidePii = !canReadCustomers;

  const listReqRef = useRef(0);
  const detailReqRef = useRef(0);
  const activeSelectedIdRef = useRef<string | null>(null);
  const refreshedRef = useRef(refreshKey);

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
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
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
  const [contactChannel, setContactChannel] =
    useState<ContactChannel>("whatsapp");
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
  const [wiServiceName, setWiServiceName] = useState(services[0]?.name ?? "");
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
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat data booking workshop.",
      });
    } finally {
      if (reqId === listReqRef.current) {
        setLoading(false);
      }
      onListLoaded();
    }
  }, [subTab, calFrom, calTo, onListLoaded]);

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
        kind: "err",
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
    // A contact typed for one booking must not be saved on the next one.
    setContactOutcome("");
    setContactNotes("");
    if (selectedId) {
      void loadBookingDetail(selectedId);
    }
  }, [selectedId, loadBookingDetail]);

  // The shell reloads after every change and when someone returns to this tab.
  useEffect(() => {
    if (refreshedRef.current === refreshKey) return;
    refreshedRef.current = refreshKey;
    void loadBookingsAndCalendar();
    void loadLinkOptions();
  }, [refreshKey, loadBookingsAndCalendar, loadLinkOptions]);

  useEffect(() => {
    if (!start) return;
    onStartHandled();
    if (start.bookingId) {
      setSubTab("all");
      setSelectedId(start.bookingId);
    }
    if (!start.form || !canWrite) return;
    setShowWalkIn(true);
    const draft = start.draft;
    if (!draft) return;
    setWalkInFromDraft(true);
    setWalkInMode("new");
    // An inactive or unknown service is left for staff to choose.
    const service = services.find((svc) => svc.name === draft.serviceName);
    if (draft.serviceName) setWiServiceName(service?.name ?? "");
    if (draft.startDate) setWiStartDate(draft.startDate);
    if (draft.startTime) setWiStartTime(draft.startTime);
    if (draft.estimatedEndDate) setWiEndDate(draft.estimatedEndDate);
    if (draft.estimatedEndTime) setWiEndTime(draft.estimatedEndTime);
    if (draft.staffNotes) setWiNotes(draft.staffNotes);
    if (draft.referralChannel) setWiReferralChannel(draft.referralChannel);
  }, [start, onStartHandled, canWrite, services]);

  async function handleTransition(
    action: "confirm" | "decline" | "reschedule" | "cancel",
  ) {
    if (!detail) return;
    const mutatedId = detail.booking.id;
    setBanner(null);
    setConflictAlert(null);
    setTransitioning(true);
    try {
      const res = await osFetch<{ booking: BookingItem }>(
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
        kind: "ok",
        text: `Booking ${res.booking.reference_code} sekarang berstatus ${statuses[res.booking.status]}.`,
      });
      onRefreshAll();
      if (activeSelectedIdRef.current === mutatedId) {
        await loadBookingDetail(mutatedId);
      }
    } catch (err) {
      if (activeSelectedIdRef.current !== mutatedId) return;
      if (err instanceof OsApiError && err.code === "VERSION_CONFLICT") {
        setConflictAlert(err.message);
      } else {
        setBanner({
          kind: "err",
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
    const { id: mutatedId, reference_code: reference } = detail.booking;
    setBanner(null);
    setLoggingContact(true);
    try {
      const { contact } = await osFetch<{ contact: BookingContactLogItem }>(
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
      setDetail((current) => withContactLogged(current, contact));
      if (activeSelectedIdRef.current !== mutatedId) return;
      // Keep anything typed while the answer was on its way.
      setContactOutcome((typed) => (typed === contactOutcome ? "" : typed));
      setContactNotes((typed) => (typed === contactNotes ? "" : typed));
      setBanner({
        kind: "ok",
        text: "Hasil kontak manual dicatat. Status booking tetap tidak berubah hingga staf mengonfirmasi.",
      });
    } catch (err) {
      // Staff may have opened another booking, so name the one that failed.
      setBanner({
        kind: "err",
        text: `Kontak untuk booking ${reference} belum tercatat. ${
          err instanceof OsApiError ? err.message : "Silakan coba lagi."
        }`,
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
        kind: "ok",
        text: `Booking manual ${res.booking.reference_code} berhasil disimpan.`,
      });
      onRefreshAll();
      setSelectedId(res.booking.id);
    } catch (err) {
      if (
        err instanceof OsApiError &&
        err.code === "PHONE_EXISTS_CONFIRM_REUSE"
      ) {
        setWiReusePrompt(err.message);
      } else {
        setBanner({
          kind: "err",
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

  const loadedRows: Array<BookingItem | CalendarItem> =
    subTab === "calendar" ? calendarItems : bookings;
  const activeRows = loadedRows.filter((row) =>
    matchesBookingSearch(row, search),
  );
  const availableVehiclesForLink = linkCustomerId
    ? vehicles.filter((v) => v.customer_id === linkCustomerId)
    : vehicles;
  const walkInVehicles = wiCustomerId
    ? vehicles.filter((v) => v.customer_id === wiCustomerId)
    : [];

  function openTab(next: SubTab) {
    if (next === subTab) return;
    setBookings([]);
    setSubTab(next);
  }

  function closeForm() {
    setShowWalkIn(false);
    setWalkInFromDraft(false);
  }

  const tabs: [SubTab, string][] = [
    ["all", hidePii ? "Jadwal Dikonfirmasi" : "Semua Booking"],
    ["calendar", "Kalender Workshop"],
  ];
  if (canReadCustomers) tabs.unshift(["pending", "Menunggu Jawaban"]);
  const listTitle = tabs.find(([tab]) => tab === subTab)?.[1] ?? "Booking";

  const booking = detail?.booking;
  const canDecide =
    booking?.status === "pending" || booking?.status === "rescheduled";

  return (
    <div className="ov-module">
      <div className="heading">
        <h1>Booking &amp; Kalender</h1>
        <div className="ov-pills">
          {tabs.map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              className="ov-pill"
              aria-pressed={subTab === tab}
              onClick={() => openTab(tab)}
            >
              {label}
            </button>
          ))}
        </div>
        {canWrite && (
          <button
            className="primary"
            type="button"
            aria-expanded={showWalkIn}
            onClick={() => (showWalkIn ? closeForm() : setShowWalkIn(true))}
          >
            <Icon name={showWalkIn ? "close" : "plus"} size={18} />
            {showWalkIn ? "Tutup Form" : "Input Booking"}
          </button>
        )}
      </div>

      <Banner message={banner} onClose={() => setBanner(null)} />

      {showWalkIn && canWrite && (
        <section className="ov-panel">
          <header>
            <h2>Input Booking Manual</h2>
            <div className="ov-pills">
              <button
                type="button"
                className="ov-pill"
                aria-pressed={walkInMode === "new"}
                onClick={() => setWalkInMode("new")}
              >
                Pelanggan Baru
              </button>
              <button
                type="button"
                className="ov-pill"
                aria-pressed={walkInMode === "existing"}
                onClick={() => setWalkInMode("existing")}
              >
                Pelanggan Terdaftar
              </button>
            </div>
          </header>
          <div className="surface ov-form-surface">
            <p className="ov-hint">
              {walkInFromDraft
                ? "Draft diisi otomatis oleh asisten. Periksa kapasitas kalender secara manual sebelum menyimpan."
                : "Untuk booking lewat WhatsApp, telepon, sales dealer, atau datang langsung. Periksa kapasitas kalender sebelum menyimpan."}
            </p>
            <form className="ov-form-grid" onSubmit={handleCreateWalkIn}>
              {walkInMode === "existing" ? (
                <>
                  <label className="ov-field">
                    <span>Pelanggan *</span>
                    <select
                      required
                      value={wiCustomerId}
                      onChange={(e) => {
                        setWiCustomerId(e.target.value);
                        setWiVehicleId("");
                      }}
                    >
                      <option value="">Pilih pelanggan</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name} ({c.phone_display})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ov-field">
                    <span>Kendaraan</span>
                    <select
                      value={wiVehicleId}
                      onChange={(e) => setWiVehicleId(e.target.value)}
                    >
                      <option value="">Tanpa / belum dipilih</option>
                      {walkInVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plate_number} — {v.make_model}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : (
                <>
                  <InputField
                    label="Nama Pelanggan *"
                    required
                    value={wiFullName}
                    onChange={setWiFullName}
                  />
                  <InputField
                    label="Nomor WA / Telepon *"
                    type="tel"
                    required
                    placeholder="08xx-xxxx-xxxx"
                    value={wiPhone}
                    onChange={(value) => {
                      setWiPhone(value);
                      setWiReusePrompt(null);
                      setWiConfirmReuse(false);
                    }}
                  />
                  <InputField
                    label="Email (opsional)"
                    type="email"
                    value={wiEmail}
                    onChange={setWiEmail}
                  />
                  <InputField
                    label="Plat Nomor (opsional)"
                    placeholder="AG 1234 XY"
                    value={wiPlate}
                    onChange={setWiPlate}
                  />
                  <InputField
                    label="Merek & Model"
                    required={Boolean(wiPlate.trim())}
                    placeholder="Innova Zenix"
                    value={wiMakeModel}
                    onChange={setWiMakeModel}
                  />
                  <InputField
                    label="Warna"
                    placeholder="Hitam"
                    value={wiColor}
                    onChange={setWiColor}
                  />
                </>
              )}
              <label className="ov-field">
                <span>Layanan *</span>
                <select
                  required
                  value={wiServiceName}
                  onChange={(e) => setWiServiceName(e.target.value)}
                >
                  <option value="" disabled>
                    {services.length === 0
                      ? "Belum ada layanan aktif"
                      : "Pilih layanan"}
                  </option>
                  {services.map((svc) => (
                    <option key={svc.id} value={svc.name}>
                      {svc.name}
                    </option>
                  ))}
                </select>
              </label>
              <ReferralSelect
                label="Sumber Info"
                value={wiReferralChannel}
                onChange={setWiReferralChannel}
              />
              <InputField
                label="Tanggal Mulai (WIB) *"
                type="date"
                required
                value={wiStartDate}
                onChange={setWiStartDate}
              />
              <InputField
                label="Jam Mulai (WIB) *"
                type="time"
                required
                value={wiStartTime}
                onChange={setWiStartTime}
              />
              <InputField
                label="Perkiraan Selesai, Tanggal *"
                type="date"
                required
                value={wiEndDate}
                onChange={setWiEndDate}
              />
              <InputField
                label="Perkiraan Selesai, Jam *"
                type="time"
                required
                value={wiEndTime}
                onChange={setWiEndTime}
              />
              <CheckRow
                label="Minta dijemput"
                checked={wiPickupRequested}
                onChange={setWiPickupRequested}
              />
              <CheckRow
                label="Minta diantar"
                checked={wiDeliveryRequested}
                onChange={setWiDeliveryRequested}
              />
              {(wiPickupRequested || wiDeliveryRequested) && (
                <InputField
                  label="Catatan lokasi jemput/antar (maks. 500 karakter)"
                  wide
                  maxLength={500}
                  placeholder="Area atau patokan, dikonfirmasi manual oleh staf"
                  value={wiPickupNotes}
                  onChange={setWiPickupNotes}
                />
              )}
              <InputField
                label="Catatan Staf"
                wide
                placeholder="Catatan kondisi atau hasil cek kapasitas"
                value={wiNotes}
                onChange={setWiNotes}
              />
              {wiReusePrompt && (
                <div role="alert" className="ov-danger-box ov-span-2">
                  <span>{wiReusePrompt}</span>
                  <CheckRow
                    label="Ya, gunakan pelanggan terdaftar ini (nama lama tidak diubah)"
                    checked={wiConfirmReuse}
                    onChange={setWiConfirmReuse}
                  />
                </div>
              )}
              <div className="ov-actions ov-span-2">
                <button
                  className="primary"
                  type="submit"
                  disabled={savingWalkIn}
                >
                  {savingWalkIn ? "Menyimpan..." : "Simpan Booking"}
                </button>
                <button className="ov-btn" type="button" onClick={closeForm}>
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
            <h2>
              {listTitle} ({activeRows.length})
            </h2>
            <button
              className="ov-btn ov-btn-sm"
              type="button"
              onClick={() => void loadBookingsAndCalendar()}
            >
              Muat Ulang
            </button>
          </header>
          <div className="surface ov-list-surface">
            {subTab === "calendar" && (
              <div className="ov-form-grid ov-filter-row">
                <InputField
                  label="Dari Tanggal (WIB)"
                  type="date"
                  value={calFrom}
                  onChange={(value) => value && setCalFrom(value)}
                />
                <InputField
                  label="Sampai Tanggal (WIB)"
                  type="date"
                  value={calTo}
                  onChange={(value) => value && setCalTo(value)}
                />
                <p className="ov-hint ov-span-2">
                  Tanda bentrok hanya peringatan. Kapasitas tetap dicek manual
                  sebelum konfirmasi.
                </p>
              </div>
            )}
            {loading && loadedRows.length === 0 ? (
              <p className="empty">Memuat daftar booking...</p>
            ) : activeRows.length === 0 ? (
              <p className="empty">
                {search.trim()
                  ? "Tidak ada booking yang cocok dengan pencarian."
                  : "Tidak ada booking pada tampilan ini."}
              </p>
            ) : (
              <ul className="ov-cards">
                {activeRows.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`ov-card${item.id === selectedId ? " is-active" : ""}`}
                      aria-pressed={item.id === selectedId}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <div className="ov-card-top">
                        <span className="ov-mono">{item.reference_code}</span>
                        <span className={`status ${item.status}`}>
                          <i />
                          {statuses[item.status]}
                        </span>
                      </div>
                      <strong className="ov-card-title">
                        {item.service_name}
                        {item.plate_number ? ` · ${item.plate_number}` : ""}
                      </strong>
                      <div className="ov-card-meta">
                        {!hidePii && (
                          <span>
                            {item.customer_name || item.guest_name || "Tamu"}
                          </span>
                        )}
                        <span>
                          {formatWibDisplay(scheduledAt(item))}
                          {item.estimated_end_at
                            ? ` → ${formatWibDisplay(item.estimated_end_at)}`
                            : ""}
                        </span>
                      </div>
                      <div className="ov-card-chips">
                        <span className="ov-chip">
                          {item.source === "walk_in"
                            ? "Input staf"
                            : "Dari website"}
                        </span>
                        <span className="ov-chip">
                          {REFERRAL_LABELS[item.referral_channel]}
                        </span>
                        {item.pickup_requested && (
                          <span className="ov-chip">Minta dijemput</span>
                        )}
                        {item.delivery_requested && (
                          <span className="ov-chip">Minta diantar</span>
                        )}
                        {"isMultiDay" in item && item.isMultiDay && (
                          <span className="ov-chip">Lebih dari 1 hari</span>
                        )}
                        {"overlapCount" in item && item.overlapCount > 0 && (
                          <span className="ov-chip warn">
                            Bentrok {item.overlapCount} jadwal
                          </span>
                        )}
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
            <h2>Detail Booking</h2>
          </header>
          <div className="surface ov-detail-surface">
            {!selectedId ? (
              <p className="empty">
                Pilih booking pada daftar untuk melihat detailnya
                {canWrite
                  ? ", mencatat kontak, dan mengonfirmasi jadwal."
                  : "."}
              </p>
            ) : detailLoading && !detail ? (
              <p className="empty">Memuat detail booking...</p>
            ) : !detail || !booking ? (
              <p className="empty">Detail booking tidak dapat dimuat.</p>
            ) : (
              <div className="ov-detail-body">
                <div className="ov-detail-head">
                  <div>
                    <span className="ov-mono">{booking.reference_code}</span>
                    <h3>{booking.service_name}</h3>
                  </div>
                  <span className={`status ${booking.status}`}>
                    <i />
                    {statuses[booking.status]}
                  </span>
                </div>

                {conflictAlert && (
                  <div role="alert" className="ov-danger-box">
                    <strong>Data booking sudah berubah</strong>
                    <span>{conflictAlert}</span>
                    <div className="ov-actions">
                      <button
                        className="ov-btn"
                        type="button"
                        onClick={() => void loadBookingDetail(booking.id)}
                      >
                        Muat Data Terbaru
                      </button>
                    </div>
                  </div>
                )}

                <div className="ov-meta-grid">
                  {!hidePii && (
                    <div>
                      <small>Pelanggan</small>
                      <strong>
                        {booking.customer_name || booking.guest_name || "Tamu"}
                        {booking.customer_phone || booking.guest_phone
                          ? ` (${booking.customer_phone || booking.guest_phone})`
                          : ""}
                      </strong>
                    </div>
                  )}
                  <div>
                    <small>Kendaraan</small>
                    <strong>
                      {booking.plate_number
                        ? `${booking.plate_number} — ${booking.make_model || ""}`
                        : "Belum ditautkan"}
                    </strong>
                  </div>
                  <div>
                    <small>Jadwal diminta (WIB)</small>
                    <strong>
                      {formatWibDisplay(booking.preferred_start_at)}
                    </strong>
                  </div>
                  <div>
                    <small>Jadwal dikonfirmasi (WIB)</small>
                    <strong>
                      {booking.confirmed_start_at
                        ? `${formatWibDisplay(booking.confirmed_start_at)}${
                            booking.estimated_end_at
                              ? ` → ${formatWibDisplay(booking.estimated_end_at)}`
                              : ""
                          }`
                        : "Belum dikonfirmasi"}
                    </strong>
                  </div>
                  <div>
                    <small>Sumber info</small>
                    <strong>{REFERRAL_LABELS[booking.referral_channel]}</strong>
                  </div>
                  <div>
                    <small>Jemput / antar</small>
                    <strong>
                      {[
                        booking.pickup_requested ? "Minta dijemput" : "",
                        booking.delivery_requested ? "Minta diantar" : "",
                      ]
                        .filter(Boolean)
                        .join(", ") || "Tidak diminta"}
                    </strong>
                  </div>
                  {!hidePii && booking.pickup_notes && (
                    <div className="ov-span-2">
                      <small>Catatan lokasi jemput/antar</small>
                      <strong>{booking.pickup_notes}</strong>
                    </div>
                  )}
                  {booking.guest_notes && (
                    <div className="ov-span-2">
                      <small>Catatan tamu</small>
                      <strong>{booking.guest_notes}</strong>
                    </div>
                  )}
                </div>

                {!hidePii && detail.whatsappLink && (
                  <div className="ov-block">
                    <div className="ov-block-head">
                      <h4>Kontak WhatsApp</h4>
                      <a
                        className="ov-btn ov-btn-sm"
                        href={detail.whatsappLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Buka WhatsApp
                      </a>
                    </div>
                    <p>
                      Membuka WhatsApp tidak mengonfirmasi jadwal secara
                      otomatis.
                    </p>
                    {booking.customer_promo_opt_out && (
                      <p className="ov-danger-box">
                        Pelanggan ini menolak promo. Hubungi hanya untuk
                        konfirmasi booking.
                      </p>
                    )}
                  </div>
                )}

                {canWrite && (
                  <div className="ov-block">
                    <h4>Keputusan &amp; Jadwal</h4>
                    <div className="ov-form-grid">
                      <InputField
                        label="Tanggal Mulai (WIB)"
                        type="date"
                        value={confirmedDate}
                        onChange={setConfirmedDate}
                      />
                      <InputField
                        label="Jam Mulai (WIB)"
                        type="time"
                        value={confirmedTime}
                        onChange={setConfirmedTime}
                      />
                      <InputField
                        label="Perkiraan Selesai, Tanggal"
                        type="date"
                        value={estimatedEndDate}
                        onChange={setEstimatedEndDate}
                      />
                      <InputField
                        label="Perkiraan Selesai, Jam"
                        type="time"
                        value={estimatedEndTime}
                        onChange={setEstimatedEndTime}
                      />
                      {canReadCustomers && (
                        <>
                          <label className="ov-field">
                            <span>Tautkan Pelanggan</span>
                            <select
                              value={linkCustomerId}
                              onChange={(e) => {
                                setLinkCustomerId(e.target.value);
                                setLinkVehicleId("");
                              }}
                            >
                              <option value="">Belum ditautkan</option>
                              {customers.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.full_name} ({c.phone_display})
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="ov-field">
                            <span>Tautkan Kendaraan</span>
                            <select
                              value={linkVehicleId}
                              onChange={(e) => setLinkVehicleId(e.target.value)}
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
                      )}
                      <CheckRow
                        label="Minta dijemput"
                        checked={editPickupRequested}
                        onChange={setEditPickupRequested}
                      />
                      <CheckRow
                        label="Minta diantar"
                        checked={editDeliveryRequested}
                        onChange={setEditDeliveryRequested}
                      />
                      {!hidePii && (
                        <InputField
                          label="Catatan lokasi jemput/antar (maks. 500 karakter)"
                          wide
                          maxLength={500}
                          value={editPickupNotes}
                          onChange={setEditPickupNotes}
                        />
                      )}
                      <ReferralSelect
                        label="Sumber Info"
                        value={editReferralChannel}
                        onChange={setEditReferralChannel}
                      />
                      <label className="ov-field ov-span-2">
                        <span>Catatan Staf</span>
                        <textarea
                          className="ov-textarea"
                          rows={2}
                          value={staffNotes}
                          onChange={(e) => setStaffNotes(e.target.value)}
                          placeholder="Hasil cek kapasitas atau alasan jadwal ulang"
                        />
                      </label>
                    </div>
                    <div className="ov-actions">
                      {canDecide && (
                        <button
                          className="primary"
                          type="button"
                          disabled={transitioning}
                          onClick={() => void handleTransition("confirm")}
                        >
                          Konfirmasi Jadwal
                        </button>
                      )}
                      {booking.status === "confirmed" && canCheckIn && (
                        <button
                          className="primary"
                          type="button"
                          onClick={() => onOpenCheckIn(booking.id)}
                        >
                          Check-in &amp; Buat WO
                        </button>
                      )}
                      {canRescheduleBooking(booking.status) && (
                        <button
                          className="ov-btn"
                          type="button"
                          disabled={transitioning}
                          onClick={() => void handleTransition("reschedule")}
                        >
                          Jadwal Ulang
                        </button>
                      )}
                      {canDecide && (
                        <button
                          className="ov-btn ov-btn-danger"
                          type="button"
                          disabled={transitioning}
                          onClick={() => void handleTransition("decline")}
                        >
                          Tolak
                        </button>
                      )}
                      {(canDecide || booking.status === "confirmed") && (
                        <button
                          className="ov-btn ov-btn-danger"
                          type="button"
                          disabled={transitioning}
                          onClick={() => void handleTransition("cancel")}
                        >
                          Batalkan
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {canWrite && (
                  <div className="ov-block">
                    <h4>Catatan Kontak ({detail.contactLogs.length})</h4>
                    <form className="ov-form-grid" onSubmit={handleLogContact}>
                      <label className="ov-field">
                        <span>Dihubungi lewat</span>
                        <select
                          value={contactChannel}
                          onChange={(e) =>
                            setContactChannel(e.target.value as ContactChannel)
                          }
                        >
                          {Object.entries(CONTACT_CHANNEL_LABELS).map(
                            ([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <InputField
                        label="Hasil kontak *"
                        required
                        placeholder="Mis. setuju jam 10.00 WIB"
                        value={contactOutcome}
                        onChange={setContactOutcome}
                      />
                      <InputField
                        label="Catatan tambahan (opsional)"
                        wide
                        value={contactNotes}
                        onChange={setContactNotes}
                      />
                      <div className="ov-actions ov-span-2">
                        <button
                          className="ov-btn"
                          type="submit"
                          disabled={loggingContact}
                        >
                          {loggingContact
                            ? "Menyimpan..."
                            : "Catat Hasil Kontak"}
                        </button>
                      </div>
                    </form>
                    {detail.contactLogs.length > 0 && (
                      <ul className="ov-readonly-lines ov-lines-wrap">
                        {detail.contactLogs.map((log) => (
                          <li key={log.id}>
                            <div>
                              <strong>{log.outcome}</strong>
                              {log.notes && <p>{log.notes}</p>}
                              <br />
                              <small>
                                {CONTACT_CHANNEL_LABELS[log.channel]}, oleh{" "}
                                {log.actor_name ||
                                  log.actor_email ||
                                  log.actor_role}
                              </small>
                            </div>
                            <small>{formatWibDisplay(log.created_at)}</small>
                          </li>
                        ))}
                      </ul>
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
