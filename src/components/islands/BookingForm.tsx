import { type SyntheticEvent, useState } from "react";

interface ApiResponse {
  message?: string | { messageHeader: string; messageBody: string };
}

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
  const [invalidFields, setInvalidFields] = useState<Record<string, boolean>>(
    {},
  );
  const [feedback, setFeedback] = useState<{
    header: string;
    body: string;
  } | null>(null);

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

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

    try {
      const res = await fetch("/api/space-rental-form/", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as ApiResponse;
      if (!res.ok) {
        setStatus("error");
        setFeedback({
          header: "Reservasi Belum Terkirim",
          body:
            typeof json.message === "string"
              ? json.message
              : "Mohon lengkapi seluruh data reservasi yang wajib diisi.",
        });
        return;
      }

      const msg =
        typeof json.message === "object" && json.message
          ? json.message
          : {
              messageHeader: "Permintaan Reservasi Diterima",
              messageBody:
                "Permintaan Anda berstatus pending. Staf Properworks akan menghubungi Anda secara manual via WhatsApp/telepon untuk konfirmasi.",
            };
      setStatus("success");
      setFeedback({ header: msg.messageHeader, body: msg.messageBody });
      form.reset();
      window.dispatchEvent(new CustomEvent("lenis:refresh"));
    } catch {
      setStatus("error");
      setFeedback({
        header: "Koneksi Terputus",
        body: "Tidak dapat menghubungi server saat ini. Silakan coba beberapa saat lagi.",
      });
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-5 rounded-[var(--radius-md)] border border-white/15 bg-black/60 p-6 backdrop-blur-md"
      noValidate
    >
      <div className="grid gap-5 md:grid-cols-2">
        <label className="grid gap-2">
          <span className="text-[1.3rem] font-medium text-white/85">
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
          <span className="text-[1.3rem] font-medium text-white/85">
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
          <span className="text-[1.3rem] font-medium text-white/85">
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
          <span className="text-[1.3rem] font-medium text-white/85">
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

      <div className="grid gap-5 md:grid-cols-3">
        <label className="grid gap-2">
          <span className="text-[1.3rem] font-medium text-white/85">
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
            <option value="PPF">Paint Protection Film (PPF)</option>
          </select>
        </label>
        <label className="grid gap-2">
          <span className="text-[1.3rem] font-medium text-white/85">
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
          <span className="text-[1.3rem] font-medium text-white/85">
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

      <label className="grid gap-2">
        <span className="text-[1.3rem] font-medium text-white/85">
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

      <p className="m-0 text-[1.25rem] text-white/70">
        Pengajuan berstatus <strong>pending</strong> — bukan konfirmasi slot
        otomatis. Staf Properworks Kediri akan memeriksa kalender workshop dan
        menghubungi Anda secara manual via WhatsApp/telepon.
      </p>

      {feedback && (
        <div
          role={status === "error" ? "alert" : "status"}
          className={`rounded-[0.45rem] border p-4 text-[1.35rem] ${
            status === "success"
              ? "border-yellow/60 bg-yellow/10 text-white"
              : "border-red-400/60 bg-red-500/15 text-red-100"
          }`}
        >
          <strong className="block font-semibold">{feedback.header}</strong>
          <span className="mt-1 block text-white/85">{feedback.body}</span>
        </div>
      )}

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
