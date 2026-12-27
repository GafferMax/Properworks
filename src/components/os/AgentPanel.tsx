import type React from "react";
import { useState } from "react";

import {
  type AgentChatResponse,
  type AgentCitationItem,
  type AgentDraftItem,
  type BookingPrefillDraft,
  OsApiError,
  type OsNavSection,
  type ReferralChannel,
  osFetch,
} from "./api-client";

interface AgentPanelProps {
  onNavigate: (section: OsNavSection) => void;
  onSelectCitation?: (citation: AgentCitationItem) => void;
  onApplyBookingDraft: (draft: BookingPrefillDraft) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "agent";
  text: string;
  response?: AgentChatResponse;
}

const STARTER_CHIPS = [
  {
    label: "Briefing Hari Ini",
    prompt: "Briefing hari ini",
  },
  {
    label: "Bantu Draft Booking",
    prompt: "Cek jadwal besok dan bantu buat permintaan untuk detailing",
  },
  {
    label: "Kandidat Follow-up WA",
    prompt: "Pelanggan mana perlu follow-up?",
  },
  {
    label: "Status Workshop & QC",
    prompt: "Status workshop dan QC saat ini?",
  },
  {
    label: "Invoice Belum Lunas",
    prompt: "Invoice mana yang masih belum lunas?",
  },
  {
    label: "Cek SOP & Harga Coating",
    prompt: "Cek SOP alur Nano Ceramic Coating",
  },
];

const MODE_BADGES: Record<
  AgentChatResponse["mode"],
  { label: string; className: string }
> = {
  llm: {
    label: "AI Aktif",
    className: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
  },
  fallback_manual: {
    label: "Fallback Manual",
    className: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  },
  refused: {
    label: "Ditolak Kebijakan",
    className: "border-red-400/40 bg-red-500/15 text-red-200",
  },
  blocked_security: {
    label: "Diblokir Keamanan",
    className: "border-red-500/50 bg-red-500/20 text-red-100",
  },
};

function toBookingPrefill(
  payload: Record<string, unknown>,
): BookingPrefillDraft {
  const referralRaw = payload.referralChannel;
  const referralChannel: ReferralChannel | undefined =
    referralRaw === "direct" ||
    referralRaw === "whatsapp" ||
    referralRaw === "sales_dealer" ||
    referralRaw === "repeat"
      ? referralRaw
      : undefined;
  return {
    serviceName:
      typeof payload.serviceName === "string" ? payload.serviceName : undefined,
    startDate:
      typeof payload.startDate === "string" ? payload.startDate : undefined,
    startTime:
      typeof payload.startTime === "string" ? payload.startTime : undefined,
    estimatedEndDate:
      typeof payload.estimatedEndDate === "string"
        ? payload.estimatedEndDate
        : undefined,
    estimatedEndTime:
      typeof payload.estimatedEndTime === "string"
        ? payload.estimatedEndTime
        : undefined,
    referralChannel,
    staffNotes:
      typeof payload.staffNotes === "string" ? payload.staffNotes : undefined,
  };
}

export default function AgentPanel({
  onNavigate,
  onSelectCitation,
  onApplyBookingDraft,
}: AgentPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setInputText("");

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const response = await osFetch<AgentChatResponse>("/api/os/agent/chat", {
        method: "POST",
        body: JSON.stringify({ message: trimmed }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "agent",
          text: response.reply,
          response,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof OsApiError
          ? err.message
          : "Gagal menghubungi layanan AI Agent internal.";
      setError(msg);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(inputText);
  }

  async function handleCopyDraft(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(null);
    }
  }

  function renderDraftCard(draft: AgentDraftItem, key: string) {
    const isBooking = draft.type === "booking_prefill";
    const waText =
      typeof draft.payload.message === "string" ? draft.payload.message : "";
    const waUrl =
      typeof draft.payload.whatsappUrl === "string" &&
      draft.payload.whatsappUrl.startsWith("https://wa.me/")
        ? draft.payload.whatsappUrl
        : null;

    return (
      <div
        key={key}
        className="rounded-[0.375rem] border border-amber-400/35 bg-amber-500/10 p-[0.875rem]"
      >
        <div className="flex flex-wrap items-center justify-between gap-[0.5rem]">
          <span className="font-semibold text-[0.9375rem] text-white">
            {draft.title}
          </span>
          <span className="rounded-[0.1563rem] border border-amber-400/40 bg-black/40 px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] text-amber-200 uppercase">
            Draft AI — Belum Disimpan / Dikirim
          </span>
        </div>
        <p className="mt-[0.3125rem] text-[0.8125rem] text-amber-100/90">
          {draft.disclaimer}
        </p>

        {isBooking ? (
          <div className="mt-[0.6875rem] space-y-[0.5rem] text-[0.8125rem] text-white/85">
            <div className="rounded-[0.25rem] border border-white/10 bg-[#121215] p-[0.625rem]">
              <div>
                <strong>Layanan:</strong>{" "}
                {String(draft.payload.serviceName || "-")}
              </div>
              <div>
                <strong>Perkiraan Jadwal (WIB):</strong>{" "}
                {String(draft.payload.startDate || "-")}{" "}
                {String(draft.payload.startTime || "")} s.d.{" "}
                {String(draft.payload.estimatedEndDate || "-")}{" "}
                {String(draft.payload.estimatedEndTime || "")}
              </div>
              {draft.payload.staffNotes ? (
                <div>
                  <strong>Catatan:</strong> {String(draft.payload.staffNotes)}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() =>
                onApplyBookingDraft(toBookingPrefill(draft.payload))
              }
              className="cursor-pointer rounded-[0.25rem] bg-[#eaff00] px-[0.875rem] py-[0.4688rem] text-[0.875rem] font-semibold text-black transition hover:bg-[#f4ff5c]"
            >
              Buka di Form Booking
            </button>
          </div>
        ) : (
          <div className="mt-[0.6875rem] space-y-[0.5625rem]">
            <pre className="whitespace-pre-wrap rounded-[0.25rem] border border-white/10 bg-[#121215] p-[0.625rem] font-sans text-[0.8125rem] text-white/90">
              {waText}
            </pre>
            <div className="flex flex-wrap gap-[0.5rem]">
              <button
                type="button"
                onClick={() => void handleCopyDraft(key, waText)}
                className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/10 px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] text-white hover:border-[#eaff00] hover:text-[#eaff00]"
              >
                {copiedId === key ? "Tersalin!" : "Salin Pesan"}
              </button>
              {waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-[0.25rem] bg-emerald-500/20 px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] font-semibold text-emerald-200 border border-emerald-400/40 hover:bg-emerald-500/30"
                >
                  Buka WA Manual
                </a>
              ) : null}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-[1.25rem]">
      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="inline-flex items-center gap-[0.5rem] rounded-[0.2187rem] border border-[#eaff00]/30 bg-[#eaff00]/10 px-[0.625rem] py-[0.2187rem] font-mono text-[0.75rem] text-[#eaff00] uppercase">
          Khusus Internal Staf — D32 Read-Only &amp; Draft-Only
        </div>
        <h2 className="mt-[0.6875rem] text-[1.375rem] font-semibold text-white">
          Properworks Internal AI Agent
        </h2>
        <p className="mt-[0.3125rem] text-[0.875rem] text-white/70">
          Asisten operasional internal dengan 6 alat baca terotorisasi (tanpa
          akses tulis database dan tanpa pengiriman pesan otomatis). Jika API
          LLM tidak aktif atau batas token tercapai, sistem otomatis beralih ke
          mode <strong>Fallback Manual</strong>.
        </p>

        <div className="mt-[1rem] flex flex-wrap gap-[0.5rem]">
          {STARTER_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={sending}
              onClick={() => void sendMessage(chip.prompt)}
              className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-[#18181c] px-[0.75rem] py-[0.4375rem] text-[0.8125rem] text-white/85 transition hover:border-[#eaff00] hover:text-[#eaff00] disabled:opacity-50"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        {error ? (
          <div
            role="alert"
            className="mb-[1rem] rounded-[0.3125rem] border border-red-400/40 bg-red-500/15 px-[0.875rem] py-[0.625rem] text-[0.875rem] text-red-100"
          >
            {error}
          </div>
        ) : null}

        <div className="min-h-[16.25rem] space-y-[1rem]">
          {messages.length === 0 ? (
            <p className="py-[2.5rem] text-center text-[0.9375rem] text-white/50">
              Pilih salah satu pintasan di atas atau tulis pertanyaan
              operasional staf.
            </p>
          ) : (
            messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[75%] rounded-[0.375rem] bg-[#eaff00] px-[0.9375rem] py-[0.625rem] text-[0.875rem] font-medium text-black">
                      {msg.text}
                    </div>
                  </div>
                );
              }
              const badge = msg.response
                ? MODE_BADGES[msg.response.mode]
                : null;
              return (
                <div
                  key={msg.id}
                  className="space-y-[0.6875rem] rounded-[0.4063rem] border border-white/10 bg-[#18181c] p-[1rem]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-[0.5rem]">
                    <span className="font-mono text-[0.75rem] text-white/60 uppercase">
                      Properworks AI Agent
                    </span>
                    {badge ? (
                      <span
                        className={`rounded-[0.1563rem] border px-[0.4688rem] py-[0.125rem] font-mono text-[0.75rem] uppercase ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    ) : null}
                  </div>
                  <p className="whitespace-pre-wrap text-[0.875rem] leading-[1.6] text-white/90">
                    {msg.text}
                  </p>

                  {msg.response?.notices.length ? (
                    <ul className="space-y-[0.25rem] rounded-[0.2813rem] border border-white/10 bg-[#121215] px-[0.75rem] py-[0.5625rem] text-[0.8125rem] text-white/70">
                      {msg.response.notices.map((note) => (
                        <li key={note}>• {note}</li>
                      ))}
                    </ul>
                  ) : null}

                  {msg.response?.citations.length ? (
                    <div className="flex flex-wrap items-center gap-[0.4375rem]">
                      <span className="font-mono text-[0.75rem] text-white/50 uppercase">
                        Sumber:
                      </span>
                      {msg.response.citations.map((cit) => (
                        <button
                          key={`${cit.kind}-${cit.id}`}
                          type="button"
                          onClick={() =>
                            onSelectCitation
                              ? onSelectCitation(cit)
                              : onNavigate(cit.routeSection)
                          }
                          className="cursor-pointer rounded-[0.1875rem] border border-white/15 bg-white/5 px-[0.5625rem] py-[0.2187rem] font-mono text-[0.75rem] text-[#eaff00] transition hover:border-[#eaff00] hover:bg-[#eaff00]/10"
                        >
                          {cit.label} →
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {msg.response?.drafts.length ? (
                    <div className="space-y-[0.625rem] pt-[0.25rem]">
                      {msg.response.drafts.map((draft, idx) =>
                        renderDraftCard(draft, `${msg.id}-draft-${idx}`),
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-[1.25rem] flex flex-wrap gap-[0.625rem] border-t border-white/10 pt-[1rem]"
        >
          <input
            type="text"
            aria-label="Pertanyaan untuk Properworks AI Agent"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            maxLength={1000}
            placeholder="Contoh: Invoice mana yang masih belum lunas?"
            className="pw-input min-w-[15rem] flex-1"
          />
          <button
            type="submit"
            disabled={sending || !inputText.trim()}
            className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1.125rem] py-[0.5937rem] text-[0.875rem] font-semibold text-black transition hover:bg-[#f4ff5c] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? "Memproses..." : "Kirim"}
          </button>
        </form>
      </section>
    </div>
  );
}
