import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ContactChannel,
  type ContactOutcome,
  type CustomerContact,
  type FollowupCandidate,
  type FollowupList as FollowupListData,
  OsApiError,
  addDaysWibDateInput,
  formatWibDisplay,
  osFetch,
  todayWibDateInput,
} from "./api-client";
import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_OUTCOME_LABELS,
  excludedFollowupText,
} from "./labels";

function errorText(err: unknown, fallback: string) {
  return err instanceof OsApiError ? err.message : fallback;
}

function ContactForm({
  candidate,
  onSaved,
}: {
  candidate: FollowupCandidate;
  onSaved: () => void;
}) {
  const [channel, setChannel] = useState<ContactChannel>("whatsapp");
  const [outcome, setOutcome] = useState<ContactOutcome>("sent");
  const [snoozeUntil, setSnoozeUntil] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await osFetch(
        `/api/os/customers/${encodeURIComponent(candidate.customerId)}/contacts`,
        {
          method: "POST",
          body: JSON.stringify({
            channel,
            outcome,
            notes: notes.trim() || undefined,
            snoozeUntil: outcome === "postponed" ? snoozeUntil : undefined,
          }),
        },
      );
      onSaved();
    } catch (err) {
      setError(errorText(err, "Gagal menyimpan catatan kontak."));
      setSaving(false);
    }
  }

  return (
    <form className="ov-form-grid" onSubmit={handleSubmit}>
      <label className="ov-field">
        <span>Dihubungi lewat</span>
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as ContactChannel)}
        >
          {Object.entries(CONTACT_CHANNEL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="ov-field">
        <span>Hasil</span>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value as ContactOutcome)}
        >
          {Object.entries(CONTACT_OUTCOME_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {outcome === "postponed" && (
        <label className="ov-field ov-span-2">
          <span>Ingatkan lagi mulai</span>
          <input
            type="date"
            required
            min={addDaysWibDateInput(todayWibDateInput(), 1)}
            value={snoozeUntil}
            onChange={(e) => setSnoozeUntil(e.target.value)}
          />
        </label>
      )}
      <label className="ov-field ov-span-2">
        <span>Catatan (opsional)</span>
        <textarea
          className="ov-textarea"
          rows={2}
          maxLength={1000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      {error && (
        <div role="alert" className="ov-banner ov-banner-err ov-span-2">
          <span>{error}</span>
        </div>
      )}
      <div className="ov-actions ov-span-2">
        <button className="primary" type="submit" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan Catatan Kontak"}
        </button>
      </div>
    </form>
  );
}

export function FollowupList({
  canWrite,
  onSelectCustomer,
}: {
  canWrite: boolean;
  onSelectCustomer: (customerId: string) => void;
}) {
  const [list, setList] = useState<FollowupListData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setError(null);
    try {
      const next = await osFetch<FollowupListData>("/api/os/followups");
      if (requestId === requestRef.current) setList(next);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(errorText(err, "Gagal memuat daftar follow-up."));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const excluded = list ? excludedFollowupText(list) : "";

  return (
    <section className="ov-panel">
      <header>
        <h2>Perlu Dihubungi{list ? ` (${list.eligibleCount})` : ""}</h2>
        <button
          className="ov-btn ov-btn-sm"
          type="button"
          onClick={() => void load()}
        >
          Muat Ulang
        </button>
      </header>
      <div className="surface ov-form-surface">
        <p className="ov-hint">
          Mobil sudah pulang minimal 14 hari, belum ada booking baru, dan belum
          dihubungi dalam 30 hari terakhir. Pesan tetap dikirim manual oleh
          staf.
        </p>
        {error && (
          <div role="alert" className="ov-banner ov-banner-err">
            <span>{error}</span>
          </div>
        )}
        {!list && !error && <p className="empty">Memuat daftar follow-up...</p>}
        {list?.candidates.length === 0 && (
          <p className="empty">Belum ada pelanggan yang perlu dihubungi.</p>
        )}
        {list && list.candidates.length > 0 && (
          <ul className="ov-stack">
            {list.candidates.map((candidate) => (
              <li className="ov-block" key={candidate.customerId}>
                <div className="ov-block-head">
                  <div>
                    <button
                      className="ov-link"
                      type="button"
                      onClick={() => onSelectCustomer(candidate.customerId)}
                    >
                      {candidate.fullName}
                    </button>
                    <small>
                      {candidate.lastServiceSummary}, pulang{" "}
                      {formatWibDisplay(candidate.lastServiceAt)}
                    </small>
                    {candidate.lastContactAt && (
                      <small>
                        Terakhir dihubungi{" "}
                        {formatWibDisplay(candidate.lastContactAt)}
                      </small>
                    )}
                  </div>
                  <div className="ov-actions">
                    <a
                      className="ov-btn ov-btn-sm"
                      href={candidate.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Buka WhatsApp
                    </a>
                    {canWrite && (
                      <button
                        className="ov-btn ov-btn-sm"
                        type="button"
                        aria-expanded={openId === candidate.customerId}
                        onClick={() =>
                          setOpenId((current) =>
                            current === candidate.customerId
                              ? null
                              : candidate.customerId,
                          )
                        }
                      >
                        Catat Kontak
                      </button>
                    )}
                  </div>
                </div>
                {canWrite && openId === candidate.customerId && (
                  <ContactForm
                    candidate={candidate}
                    onSaved={() => {
                      setOpenId(null);
                      void load();
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {list && list.eligibleCount > list.candidates.length && (
          <p className="ov-hint">
            Ditampilkan {list.candidates.length} pelanggan yang paling lama
            menunggu.
          </p>
        )}
        {excluded && <p className="ov-hint">{excluded}</p>}
      </div>
    </section>
  );
}

export function ContactHistory({ customerId }: { customerId: string }) {
  const [contacts, setContacts] = useState<CustomerContact[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setError(null);
    osFetch<{ contacts: CustomerContact[] }>(
      `/api/os/customers/${encodeURIComponent(customerId)}/contacts`,
    ).then(
      (res) => {
        if (current) setContacts(res.contacts);
      },
      (err) => {
        if (current) setError(errorText(err, "Gagal memuat riwayat kontak."));
      },
    );
    return () => {
      current = false;
    };
  }, [customerId]);

  return (
    <div className="ov-block">
      <h4>Riwayat Kontak</h4>
      {error && (
        <div role="alert" className="ov-banner ov-banner-err">
          <span>{error}</span>
        </div>
      )}
      {contacts?.length === 0 && (
        <p>Belum ada kontak follow-up yang dicatat.</p>
      )}
      {contacts && contacts.length > 0 && (
        <ul className="ov-readonly-lines">
          {contacts.map((contact) => (
            <li key={contact.id}>
              <div>
                <strong>
                  {CONTACT_CHANNEL_LABELS[contact.channel]}:{" "}
                  {CONTACT_OUTCOME_LABELS[contact.outcome]}
                  {contact.snooze_until
                    ? ` sampai ${contact.snooze_until}`
                    : ""}
                </strong>
                {contact.notes && <p>{contact.notes}</p>}
                <small>
                  {formatWibDisplay(contact.created_at)}
                  {contact.actor_name ? `, oleh ${contact.actor_name}` : ""}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
