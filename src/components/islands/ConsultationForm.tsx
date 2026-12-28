import { type SyntheticEvent, useState } from "react";
import ChatFallback from "./ChatFallback";
import {
  buildConsultationMessage,
  formDataToFields,
  shouldOfferChatFallback,
} from "./chat-fallback";

interface ApiResponse {
  message?: string | { messageHeader: string; messageBody: string };
}

const REQUIRED_FIELDS: Array<{ key: string; label: string }> = [
  { key: "name", label: "Nama Lengkap" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Nomor WhatsApp / Telepon" },
  { key: "contact_preference", label: "Kontak Pilihan" },
];

export default function ConsultationForm() {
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
        header: "Data Konsultasi Belum Lengkap",
        body: `Mohon lengkapi kolom wajib berikut: ${missingLabels.join(", ")}.`,
      });
      return;
    }

    setInvalidFields({});
    setStatus("submitting");
    const fallbackMessage = buildConsultationMessage(
      formDataToFields(formData),
    );

    try {
      const res = await fetch("/api/membership-signup-form/", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as ApiResponse;
      if (!res.ok || typeof json.message !== "object" || !json.message) {
        setStatus("error");
        setFeedback({
          header: "Pengiriman Gagal",
          body:
            typeof json.message === "string"
              ? json.message
              : "Mohon periksa kembali seluruh kolom yang wajib diisi.",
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
      });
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
            placeholder="Contoh: Budi Santoso"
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
            Nomor WhatsApp / Telepon *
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

      <label className="grid gap-2">
        <span className="text-[0.875rem] font-medium text-white/85">
          Layanan yang Diminati
        </span>
        <select
          name="membership_tier"
          defaultValue="Detailing"
          className="pw-input"
        >
          <option value="Premium Wash">Premium Wash</option>
          <option value="Detailing">Detailing &amp; Paint Correction</option>
          <option value="Nano Ceramic Coating">Nano Ceramic Coating</option>
          <option value="PPF">Paint Protection Film (PPF)</option>
          <option value="Konsultasi Umum">Masih ingin konsultasi dulu</option>
        </select>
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
            : "Kirim Permintaan Konsultasi"}
        </button>
      </div>
    </form>
  );
}
