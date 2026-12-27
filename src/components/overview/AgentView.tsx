import type React from "react";
import { useCallback, useEffect, useState } from "react";
import {
  type AgentChatResponse,
  type AgentCitationItem,
  type AgentDraftItem,
  type AgentLogEntry,
  OsApiError,
  formatWibDisplay,
  osFetch,
} from "../os/api-client";
import { Icon } from "./Icon";

interface Props {
  permissions: string[];
  onNavigateCitation: (citation: AgentCitationItem) => void;
}

interface ChatTurn {
  id: string;
  prompt: string;
  response: AgentChatResponse;
  createdAt: string;
}

const MODE_META: Record<
  AgentChatResponse["mode"],
  { label: string; className: string }
> = {
  llm: { label: "AI Aktif", className: "st-paid" },
  fallback_manual: { label: "Fallback Manual", className: "st-draft" },
  refused: { label: "Ditolak RBAC", className: "st-void" },
  blocked_security: { label: "Blokir Keamanan", className: "st-void" },
};

const OUTCOME_META: Record<
  AgentLogEntry["outcome"],
  { label: string; className: string }
> = {
  ok: { label: "AI Aktif", className: "st-paid" },
  fallback_manual: { label: "Fallback Manual", className: "st-draft" },
  refused: { label: "Ditolak RBAC", className: "st-void" },
  blocked_security: { label: "Blokir Keamanan", className: "st-void" },
  error: { label: "Error", className: "st-void" },
};

function parseToolsCalled(rawJson: string): string[] {
  try {
    const parsed = JSON.parse(rawJson || "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

const STARTER_PROMPTS: Array<{
  label: string;
  prompt: string;
  permission?: string;
}> = [
  {
    label: "Briefing Hari Ini",
    prompt: "Apa pekerjaan hari ini yang harus ditindaklanjuti?",
  },
  {
    label: "Bantu Draft Booking",
    prompt: "Cek jadwal besok dan bantu buat permintaan untuk detailing.",
    permission: "bookings:write",
  },
  {
    label: "Kandidat Follow-up WA",
    prompt: "Pelanggan mana perlu follow-up?",
    permission: "customers:read",
  },
  {
    label: "Status Workshop & QC",
    prompt: "Mobil mana siap diserahterimakan dan pekerjaan apa terhambat?",
  },
  {
    label: "Invoice Belum Lunas",
    prompt: "Invoice mana yang masih belum lunas?",
    permission: "invoices:read",
  },
  {
    label: "SOP & Edukasi Harga",
    prompt: "Apa SOP dan harga ceramic coating?",
  },
];

function buildBookingPrefillUrl(payload: Record<string, unknown>): string {
  const params = new URLSearchParams({
    section: "bookings",
    action: "new",
  });
  for (const key of [
    "serviceName",
    "startDate",
    "startTime",
    "estimatedEndDate",
    "estimatedEndTime",
    "referralChannel",
    "staffNotes",
  ]) {
    const val = payload[key];
    if (typeof val === "string" && val.trim()) {
      params.set(`pf_${key}`, val.trim());
    }
  }
  return `/os/?${params.toString()}`;
}

export function AgentView({ permissions, onNavigateCitation }: Props) {
  const canReadLogs = permissions.includes("audit:read");

  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showLogs, setShowLogs] = useState(false);
  const [logs, setLogs] = useState<AgentLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadLogs = useCallback(async () => {
    if (!canReadLogs) return;
    setLoadingLogs(true);
    try {
      const res = await osFetch<{ logs: AgentLogEntry[] }>(
        "/api/os/agent/logs?limit=25",
        { cache: "no-store" },
      );
      setLogs(res.logs);
    } catch {
      // Non-blocking for chat panel
    } finally {
      setLoadingLogs(false);
    }
  }, [canReadLogs]);

  useEffect(() => {
    if (showLogs && canReadLogs) {
      void loadLogs();
    }
  }, [showLogs, canReadLogs, loadLogs]);

  async function submitPrompt(messageText: string) {
    const clean = messageText.trim();
    if (!clean || sending) return;
    setError(null);
    setSending(true);
    try {
      const response = await osFetch<AgentChatResponse>("/api/os/agent/chat", {
        method: "POST",
        body: JSON.stringify({ message: clean }),
      });
      setTurns((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${prev.length}`,
          prompt: clean,
          response,
          createdAt: new Date().toISOString(),
        },
      ]);
      setInput("");
      if (showLogs && canReadLogs) {
        void loadLogs();
      }
    } catch (err) {
      setError(
        err instanceof OsApiError
          ? err.message
          : "Gagal menghubungi Properworks AI Agent.",
      );
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitPrompt(input);
  }

  async function copyDraftText(draftKey: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(draftKey);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  }

  const visibleStarters = STARTER_PROMPTS.filter(
    (s) => !s.permission || permissions.includes(s.permission),
  );

  return (
    <div className="ov-module">
      <div className="heading">
        <h1>Asisten AI Operasional</h1>
        <span className="ov-chip ok">Read-Only &amp; Draf Manual (D32)</span>
        {canReadLogs && (
          <button
            type="button"
            className="ov-btn ov-btn-sm"
            onClick={() => setShowLogs((v) => !v)}
          >
            <Icon name="shield" size={16} />
            {showLogs ? "Tutup Log Agent" : "Log Aktivitas (Owner)"}
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="ov-banner ov-banner-err">
          <span>{error}</span>
          <button
            type="button"
            aria-label="Tutup pesan"
            onClick={() => setError(null)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <section className="ov-panel">
        <header>
          <h2>{visibleStarters.length} Kapabilitas Sesuai Peran</h2>
        </header>
        <div className="surface ov-form-surface">
          <p className="ov-hint">
            Asisten membaca data langsung dari Properworks OS sesuai peran akun
            Anda. AI tidak pernah menyimpan booking, menerbitkan invoice, atau
            mengirim WhatsApp otomatis — setiap draf tetap diverifikasi staf.
          </p>
          <div className="ov-quick-chips">
            {visibleStarters.map((item) => (
              <button
                key={item.label}
                type="button"
                className="ov-pill ov-starter-chip"
                disabled={sending}
                onClick={() => void submitPrompt(item.prompt)}
              >
                <Icon name="sparkle" size={14} />
                {item.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleFormSubmit} className="ov-agent-form">
            <input
              type="text"
              className="ov-input"
              maxLength={1000}
              aria-label="Tanya asisten AI Properworks OS"
              placeholder={
                permissions.includes("invoices:read")
                  ? "Tanyakan prioritas hari ini, jadwal besok, follow-up WA, status WO, piutang, atau SOP..."
                  : "Tanyakan prioritas workshop hari ini, status WO & QC, jadwal, atau SOP..."
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="submit"
              className="primary"
              disabled={sending || !input.trim()}
            >
              <Icon name="send" size={16} />
              {sending ? "Memproses..." : "Kirim"}
            </button>
          </form>
        </div>
      </section>

      <section className="ov-panel">
        <header>
          <h2>Percakapan Asisten ({turns.length})</h2>
        </header>
        <div className="surface ov-detail-surface">
          {turns.length === 0 ? (
            <p className="empty">
              Pilih salah satu tombol cepat di atas atau ketik pertanyaan
              operasional untuk memulai briefing.
            </p>
          ) : (
            <div className="ov-agent-thread">
              {turns.map((turn) => {
                const modeInfo = MODE_META[turn.response.mode];
                return (
                  <article key={turn.id} className="ov-agent-turn">
                    <div className="ov-agent-user">
                      <span className="ov-mono">Staf</span>
                      <p>{turn.prompt}</p>
                    </div>
                    <div className="ov-agent-reply">
                      <div className="ov-block-head">
                        <span className="ov-mono">Properworks AI Agent</span>
                        <span className={`status ${modeInfo.className}`}>
                          <i />
                          {modeInfo.label}
                        </span>
                      </div>
                      <pre className="ov-agent-text">{turn.response.reply}</pre>

                      {turn.response.notices.length > 0 && (
                        <ul className="ov-agent-notices">
                          {turn.response.notices.map((note) => (
                            <li key={note}>{note}</li>
                          ))}
                        </ul>
                      )}

                      {turn.response.citations.length > 0 && (
                        <div className="ov-agent-citations">
                          <small>Sumber &amp; Record Terkait:</small>
                          <div className="ov-quick-chips">
                            {turn.response.citations.map((cit) => (
                              <button
                                key={`${cit.kind}-${cit.id}`}
                                type="button"
                                className="ov-chip ov-citation-btn"
                                onClick={() => onNavigateCitation(cit)}
                              >
                                {cit.label}
                                <Icon name="right" size={12} />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {turn.response.drafts.length > 0 && (
                        <div className="ov-agent-drafts">
                          {turn.response.drafts.map(
                            (draft: AgentDraftItem, dIdx: number) => {
                              const draftKey = `${turn.id}-${dIdx}`;
                              const waMessage = String(
                                draft.payload.message || "",
                              );
                              const waUrl =
                                typeof draft.payload.whatsappUrl === "string"
                                  ? draft.payload.whatsappUrl
                                  : null;
                              return (
                                <div key={draftKey} className="ov-draft-card">
                                  <div className="ov-draft-disclaimer">
                                    {draft.disclaimer}
                                  </div>
                                  <strong>{draft.title}</strong>
                                  {draft.type === "booking_prefill" ? (
                                    <>
                                      <p className="ov-hint">
                                        Layanan:{" "}
                                        <strong>
                                          {String(
                                            draft.payload.serviceName || "—",
                                          )}
                                        </strong>{" "}
                                        · Mulai:{" "}
                                        {String(draft.payload.startDate || "—")}{" "}
                                        {String(draft.payload.startTime || "")}{" "}
                                        WIB
                                      </p>
                                      <div className="ov-actions">
                                        <a
                                          className="primary ov-btn-sm"
                                          href={buildBookingPrefillUrl(
                                            draft.payload,
                                          )}
                                        >
                                          <Icon name="calendar" size={15} />
                                          Buka di Form Booking Manual
                                        </a>
                                      </div>
                                    </>
                                  ) : (
                                    <>
                                      <p className="ov-draft-msg">
                                        {waMessage}
                                      </p>
                                      <div className="ov-actions">
                                        <button
                                          type="button"
                                          className="ov-btn ov-btn-sm"
                                          onClick={() =>
                                            void copyDraftText(
                                              draftKey,
                                              waMessage,
                                            )
                                          }
                                        >
                                          <Icon name="copy" size={15} />
                                          {copiedId === draftKey
                                            ? "Tersalin!"
                                            : "Salin Pesan"}
                                        </button>
                                        {waUrl && (
                                          <a
                                            className="primary ov-btn-sm"
                                            href={waUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            <Icon name="right" size={15} />
                                            Buka WA Manual
                                          </a>
                                        )}
                                      </div>
                                    </>
                                  )}
                                </div>
                              );
                            },
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {showLogs && canReadLogs && (
        <section className="ov-panel">
          <header>
            <h2>Log Aktivitas AI Agent (Bebas PII)</h2>
            <button
              type="button"
              className="ov-btn ov-btn-sm"
              onClick={() => void loadLogs()}
            >
              Muat Ulang
            </button>
          </header>
          <div className="surface ov-detail-surface">
            {loadingLogs ? (
              <p className="empty">Memuat log aktivitas...</p>
            ) : logs.length === 0 ? (
              <p className="empty">Belum ada aktivitas AI Agent tercatat.</p>
            ) : (
              <ul className="ov-readonly-lines">
                {logs.map((log) => {
                  const tools = parseToolsCalled(log.tools_called_json);
                  const totalTokens =
                    (log.prompt_tokens || 0) + (log.completion_tokens || 0);
                  const outcomeInfo = OUTCOME_META[log.outcome];
                  return (
                    <li key={log.id}>
                      <div>
                        <strong>
                          {log.actor_role.toUpperCase()} · {log.intent_category}{" "}
                          ({tools.join(", ") || "—"})
                        </strong>
                        <small>
                          {formatWibDisplay(log.created_at)} · {log.provider}
                          {log.model ? `/${log.model}` : ""} · {totalTokens}{" "}
                          token · {log.latency_ms}ms
                        </small>
                      </div>
                      <span className={`status ${outcomeInfo.className}`}>
                        <i />
                        {outcomeInfo.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
