import { type SyntheticEvent, useState } from "react";
import ChatFallback from "./ChatFallback";
import {
  buildReservationMessage,
  formDataToFields,
  shouldOfferChatFallback,
} from "./chat-fallback";

interface ApiResponse {
  referenceCode?: string | null;
  message?: string | { messageHeader: string; messageBody: string };
}

const PREFERRED_TIME_OPTIONS = [
  "09:00",
  "10:00",
  "11:00",
  "12:00",
  "13:00",
  "14:00",
  "15:00",
  "16:00",
  "17:00",
];

const REQUIRED_FIELDS: Array<{ key: string; label: string }> = [
  { key: "name", label: "Nama Lengkap" },
  { key: "email", label: "Email" },
  { key: "phone", label: "WhatsApp / Telepon" },
  { key: "contact_preference", label: "Kontak Pilihan" },
  { key: "rental_space", label: "Pilihan Layanan" },
  { key: "event_date", label: "Preferensi Tanggal" },
  { key: "guest_count", label: "Jumlah Kendaraan" },
  { key: "event_desc", label: "Tipe Mobil & Catatan Kondisi" },
];

export default function BookingForm() {
  const [status, setStatus] = useState<
    "idle" | "submitting" | "success" | "error"
  >("idle");
  const [pickupRequested, setPickupRequested] = useState(false);
  const [deliveryRequested, setDeliveryRequested] = useState(false);
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>(
    {},
  );
  const [feedback, setFeedback] = useState<{
    header: string;
    body: string;
    referenceCode?: string | null;
  } | null>(null);
  const [chatMessage, setChatMessage] = useState<string | null>(null);

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setChatMessage(null);

    const form = event.currentTarget;
    const formData = new FormData(form);

    const missing: Record<string, boolean> = {};
    const missingLabels: string[] = [];
    for (const { key, label } of REQUIRED_FIELDS) {
      const value = String(formData.get(key) ?? "").trim();
      if (!value) {
        missing[key] = true;
        missingLabels.push(label);
      }
    }

    const emailVal = String(formData.get("email") ?? "").trim();
    if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(emailVal)) {
      missing.email = true;
      setInvalidFields(missing);
      setStatus("error");
      setFeedback({
        header: "Format Email Tidak Valid",
        body: "Mohon masukkan alamat email yang benar (contoh: nama@contoh.com).",
      });
      return;
    }

    if (missingLabels.length > 0) {
      setInvalidFields(missing);
      setStatus("error");
      setFeedback({
        header: "Data Reservasi Belum Lengkap",
        body: `Mohon lengkapi kolom wajib berikut: ${missingLabels.join(", ")}.`,
      });
      return;
    }

    setInvalidFields({});
    setStatus("submitting");
    const fallbackMessage = buildReservationMessage(formDataToFields(formData));

    try {
      const res = await fetch("/api/space-rental-form/", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as ApiResponse;
      const referenceCode =
        typeof json.referenceCode === "string" ? json.referenceCode.trim() : "";
      if (
        !res.ok ||
        !referenceCode ||
        typeof json.message !== "object" ||
        !json.message
      ) {
        setStatus("error");
        setFeedback({
          header: "Reservasi Belum Terkirim",
          body:
            typeof json.message === "string"
              ? json.message
              : "Mohon lengkapi seluruh data reservasi yang wajib diisi.",
        });
        if (shouldOfferChatFallback(res.status)) {
          setChatMessage(fallbackMessage);
        }
        return;
      }

      setStatus("success");
      setFeedback({
        header: json.message.messageHeader,
        body: json.message.messageBody,
        referenceCode,
      });
      setPickupRequested(false);
      setDeliveryRequested(false);
      form.reset();
      window.dispatchEvent(new CustomEvent("lenis:refresh"));
    } catch {
      setStatus("error");
      setFeedback({
        header: "Koneksi Terputus",
        body: "Tidak dapat menghubungi server saat ini. Silakan coba beberapa saat lagi.",
      });
      setChatMessage(fallbackMessage);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-5 rounded-[var(--radius-md)] border border-white/15 bg-black/60 p-6 backdrop-blur-md"
      noValidate
    >
      <p className="m-0 rounded-[0.25rem] border border-yellow/35 bg-yellow/10 px-4 py-3 text-[0.8125rem] text-white/90">
        Semua perawatan di Properworks Kediri dilakukan melalui reservasi
        (booking).
      </p>

      <div className="grid gap-5 md:grid-cols-2">
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Nama Lengkap *
          </span>
          <input
            name="name"
            type="text"
            required
            aria-invalid={invalidFields.name || undefined}
            autoComplete="name"
            placeholder="Nama pemilik kendaraan"
            className="pw-input"
          />
        </label>
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Email *
          </span>
          <input
            name="email"
            type="email"
            required
            aria-invalid={invalidFields.email || undefined}
            autoComplete="email"
            placeholder="nama@contoh.com"
            className="pw-input"
          />
        </label>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            WhatsApp / Telepon *
          </span>
          <input
            name="phone"
            type="tel"
            required
            aria-invalid={invalidFields.phone || undefined}
            autoComplete="tel"
            placeholder="08xx-xxxx-xxxx"
            className="pw-input"
          />
        </label>
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Kontak Pilihan *
          </span>
          <select
            name="contact_preference"
            required
            aria-invalid={invalidFields.contact_preference || undefined}
            defaultValue="whatsapp"
            className="pw-input"
          >
            <option value="whatsapp">WhatsApp</option>
            <option value="phone">Telepon</option>
            <option value="email">Email</option>
          </select>
        </label>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Pilihan Layanan *
          </span>
          <select
            name="rental_space"
            required
            aria-invalid={invalidFields.rental_space || undefined}
            defaultValue=""
            className="pw-input"
          >
            <option value="" disabled>
              Pilih layanan
            </option>
            <option value="Premium Wash">Premium Wash</option>
            <option value="Detailing">Detailing &amp; Paint Correction</option>
            <option value="Nano Ceramic Coating">Nano Ceramic Coating</option>
            <option value="Paint Protection Film (PPF)">
              Paint Protection Film (PPF)
            </option>
          </select>
        </label>
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Preferensi Tanggal *
          </span>
          <input
            name="event_date"
            type="date"
            required
            aria-invalid={invalidFields.event_date || undefined}
            className="pw-input"
          />
        </label>
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Preferensi Jam (WIB)
          </span>
          <select
            name="preferred_time"
            defaultValue="09:00"
            className="pw-input"
          >
            {PREFERRED_TIME_OPTIONS.map((slot) => (
              <option key={slot} value={slot}>
                {slot} WIB
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Jumlah Kendaraan *
          </span>
          <input
            name="guest_count"
            type="number"
            min={1}
            max={10}
            defaultValue={1}
            required
            aria-invalid={invalidFields.guest_count || undefined}
            className="pw-input"
          />
        </label>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Sumber Info (Opsional)
          </span>
          <select
            name="referral_channel"
            defaultValue="direct"
            className="pw-input"
          >
            <option value="direct">Langsung / Web</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="sales_dealer">Sales Dealer</option>
            <option value="repeat">Pelanggan Berulang</option>
          </select>
        </label>
        <div className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Opsi Pick-up &amp; Antar (Opsional)
          </span>
          <div className="flex flex-wrap gap-4 rounded-[0.25rem] border border-white/15 bg-black/40 px-4 py-3 text-[0.8125rem] text-white/90">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                name="pickup_requested"
                value="1"
                checked={pickupRequested}
                onChange={(e) => setPickupRequested(e.target.checked)}
                className="h-4 w-4 accent-[#eaff00]"
              />
              <span>Ajukan permintaan pick-up</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                name="delivery_requested"
                value="1"
                checked={deliveryRequested}
                onChange={(e) => setDeliveryRequested(e.target.checked)}
                className="h-4 w-4 accent-[#eaff00]"
              />
              <span>Ajukan permintaan antar selesai</span>
            </label>
          </div>
          <p className="m-0 text-[0.75rem] text-white/65">
            Permintaan jemput/antar dikonfirmasi manual oleh staf sesuai area,
            bukan penjadwalan otomatis.
          </p>
        </div>
      </div>

      {pickupRequested || deliveryRequested ? (
        <label className="grid gap-2">
          <span className="text-[0.875rem] font-medium text-white/85">
            Catatan Lokasi Jemput/Antar (Opsional, maks. 500 karakter)
          </span>
          <textarea
            name="pickup_notes"
            rows={2}
            maxLength={500}
            placeholder="Area atau patokan lokasi jemput/antar. Permintaan jemput/antar dikonfirmasi manual oleh staf sesuai area, bukan penjadwalan otomatis."
            className="pw-input"
          />
        </label>
      ) : null}

      <label className="grid gap-2">
        <span className="text-[0.875rem] font-medium text-white/85">
          Tipe Mobil &amp; Catatan Kondisi *
        </span>
        <textarea
          name="event_desc"
          rows={4}
          required
          aria-invalid={invalidFields.event_desc || undefined}
          placeholder="Contoh: Innova Zenix hitam, ingin konsultasi paint correction + nano ceramic atau opsi antar-jemput."
          className="pw-input"
        />
      </label>

      <div className="hidden" aria-hidden="true">
        <label>
          Jangan isi kolom ini
          <input
            name="secret_field"
            type="text"
            tabIndex={-1}
            autoComplete="off"
          />
        </label>
      </div>

      <p className="m-0 text-[0.8125rem] text-white/70">
        Pengajuan berstatus <strong>pending</strong> — bukan konfirmasi slot
        otomatis. Staf Properworks Kediri akan memeriksa kalender workshop dan
        menghubungi Anda secara manual via WhatsApp/telepon.
      </p>

      {feedback && (
        <div
          role={status === "error" ? "alert" : "status"}
          className={`rounded-[0.2813rem] border p-4 text-[0.875rem] ${
            status === "success"
              ? "border-yellow/60 bg-yellow/10 text-white"
              : "border-red-400/60 bg-red-500/15 text-red-100"
          }`}
        >
          <strong className="block font-semibold">{feedback.header}</strong>
          {feedback.referenceCode ? (
            <span className="mt-2 inline-block rounded-[0.1875rem] border border-yellow/60 bg-black/50 px-3 py-1 font-mono text-[0.875rem] tracking-[0.06em] text-yellow">
              Ref: {feedback.referenceCode}
            </span>
          ) : null}
          <span className="mt-1 block text-white/85">{feedback.body}</span>
        </div>
      )}

      {chatMessage ? <ChatFallback message={chatMessage} /> : null}

      <div>
        <button
          type="submit"
          disabled={status === "submitting"}
          className="pw-btn pw-btn--yellow w-full justify-center md:w-auto"
        >
          {status === "submitting"
            ? "Mengirim..."
            : "Ajukan Permintaan Reservasi"}
        </button>
      </div>
    </form>
  );
}
