import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { Banner, type BannerMessage } from "./Banner";
import {
  type AgentLogEntry,
  type AuditLogEntry,
  type AuthUser,
  type BackupItem,
  OsApiError,
  type ServiceItem,
  type UserRole,
  formatBytes,
  formatWibDisplay,
  osFetch,
  runPostRestoreRefresh,
} from "./api-client";
import { ROLE_LABELS } from "./labels";

type Tab = "prices" | "users" | "backups" | "logs";

const TABS: [Tab, string][] = [
  ["prices", "Harga Layanan"],
  ["users", "Akun Staf"],
  ["backups", "Backup"],
  ["logs", "Catatan Aktivitas"],
];

function ServiceForm({
  service,
  onSaved,
  onMessage,
}: {
  service: ServiceItem;
  onSaved: (service: ServiceItem) => void;
  onMessage: (message: BannerMessage | null) => void;
}) {
  const [price, setPrice] = useState(String(service.estimated_price_idr));
  const [duration, setDuration] = useState(
    String(service.default_duration_min),
  );
  const [priceVerified, setPriceVerified] = useState(service.price_verified);
  const [active, setActive] = useState(service.active);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onMessage(null);
    try {
      const res = await osFetch<{ service: ServiceItem }>(
        `/api/os/services/${encodeURIComponent(service.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            priceIdr: Number(price),
            durationMinutes: Number(duration),
            priceVerified,
            active,
          }),
        },
      );
      onSaved(res.service);
      onMessage({ kind: "ok", text: `${res.service.name} tersimpan.` });
    } catch (err) {
      onMessage({
        kind: "err",
        text: `${service.name}: ${
          err instanceof OsApiError
            ? err.message
            : "Layanan belum tersimpan. Silakan coba lagi."
        }`,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="ov-block"
      aria-label={`Harga ${service.name}`}
      onSubmit={handleSubmit}
    >
      <div className="ov-block-head">
        <h4>{service.name}</h4>
        <div className="ov-card-chips">
          <span className={`ov-chip${service.price_verified ? " ok" : ""}`}>
            {service.price_verified ? "Harga sudah pasti" : "Harga belum pasti"}
          </span>
          {!service.active && <span className="ov-chip">Nonaktif</span>}
        </div>
      </div>
      <div className="ov-form-grid">
        <label className="ov-field">
          <span>Harga (Rp)</span>
          <input
            type="number"
            inputMode="numeric"
            required
            min={0}
            max={1_000_000_000}
            step={1}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label className="ov-field">
          <span>Durasi (menit)</span>
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={43_200}
            step={1}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
        <label className="ov-check-row">
          <input
            type="checkbox"
            checked={priceVerified}
            onChange={(e) => setPriceVerified(e.target.checked)}
          />
          <span>Harga sudah pasti</span>
        </label>
        <label className="ov-check-row">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          <span>Layanan aktif</span>
        </label>
        <div className="ov-actions ov-span-2">
          <button
            className="ov-btn"
            type="submit"
            disabled={saving}
            aria-label={`Simpan ${service.name}`}
          >
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
    </form>
  );
}

function PasswordResetForm({
  target,
  onDone,
  onCancel,
  onMessage,
}: {
  target: AuthUser;
  onDone: () => void;
  onCancel: () => void;
  onMessage: (message: BannerMessage | null) => void;
}) {
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    onMessage(null);
    if (password !== repeated) {
      onMessage({ kind: "err", text: "Kata sandi baru tidak sama." });
      return;
    }
    setSaving(true);
    try {
      await osFetch<{ ok: boolean }>(
        `/api/os/users/${encodeURIComponent(target.id)}/password`,
        { method: "POST", body: JSON.stringify({ newPassword: password }) },
      );
      onMessage({
        kind: "ok",
        text: `Kata sandi ${target.email} diganti dan semua perangkatnya dikeluarkan. Sampaikan langsung ke orangnya, lalu minta ia menggantinya di menu Akun Saya.`,
      });
      onDone();
    } catch (err) {
      onMessage({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Kata sandi belum diganti. Silakan coba lagi.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="ov-form-grid"
      aria-label={`Kata sandi baru untuk ${target.name}`}
      onSubmit={handleSubmit}
    >
      <label className="ov-field">
        <span>Kata sandi baru (min. 10 karakter)</span>
        <input
          type="password"
          required
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label className="ov-field">
        <span>Ulangi kata sandi baru</span>
        <input
          type="password"
          required
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
          value={repeated}
          onChange={(e) => setRepeated(e.target.value)}
        />
      </label>
      <div className="ov-actions ov-span-2">
        <button className="primary" type="submit" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan Kata Sandi"}
        </button>
        <button className="ov-btn" type="button" onClick={onCancel}>
          Batal
        </button>
      </div>
    </form>
  );
}

/** Remounts a form when the server values change, so it never shows old prices. */
function serviceKey(service: ServiceItem) {
  return [
    service.id,
    service.estimated_price_idr,
    service.default_duration_min,
    service.price_verified,
    service.active,
  ].join(":");
}

export function SettingsView({
  currentUser,
  services,
  onServiceSaved,
  onSessionRefresh,
}: {
  currentUser: AuthUser;
  services: ServiceItem[];
  onServiceSaved: (service: ServiceItem) => void;
  onSessionRefresh: () => Promise<boolean>;
}) {
  const [tab, setTab] = useState<Tab>("prices");
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [agentLogs, setAgentLogs] = useState<AgentLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("staff");
  const [newPassword, setNewPassword] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);

  const [creatingBackup, setCreatingBackup] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersRes, backupsRes, logsRes, agentLogsRes] = await Promise.all([
        osFetch<{ users: AuthUser[] }>("/api/os/users"),
        osFetch<{ backups: BackupItem[] }>("/api/os/backups"),
        osFetch<{ logs: AuditLogEntry[] }>("/api/os/audit-logs?limit=50"),
        osFetch<{ logs: AgentLogEntry[] }>("/api/os/agent/logs?limit=50"),
      ]);
      setUsers(usersRes.users);
      setBackups(backupsRes.backups);
      setLogs(logsRes.logs);
      setAgentLogs(agentLogsRes.logs);
      setLoaded(true);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat data pengaturan sistem.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  async function handleCreateUser(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setBanner(null);
    setCreatingUser(true);
    try {
      await osFetch<{ user: AuthUser }>("/api/os/users", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          role: newRole,
          password: newPassword,
        }),
      });
      setNewName("");
      setNewEmail("");
      setNewRole("staff");
      setNewPassword("");
      setBanner({ kind: "ok", text: "Akun staf baru berhasil dibuat." });
      await loadAdminData();
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menambahkan akun staf.",
      });
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleToggleActive(target: AuthUser) {
    setBanner(null);
    try {
      await osFetch<{ user: AuthUser }>(
        `/api/os/users/${encodeURIComponent(target.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ active: !target.active }),
        },
      );
      setBanner({
        kind: "ok",
        text: `Status akun ${target.email} berhasil diperbarui.`,
      });
      await loadAdminData();
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mengubah status akun staf.",
      });
    }
  }

  async function handleCreateBackup() {
    setBanner(null);
    setCreatingBackup(true);
    try {
      const res = await osFetch<{
        backup: { filename: string; bytes: number };
      }>("/api/os/backups", { method: "POST" });
      setBanner({
        kind: "ok",
        text: `Backup dibuat: ${res.backup.filename} (${formatBytes(res.backup.bytes)}).`,
      });
      await loadAdminData();
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof OsApiError ? err.message : "Gagal membuat backup.",
      });
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleConfirmRestore(filename: string) {
    setBanner(null);
    setRestoring(true);
    try {
      const res = await osFetch<{
        restoredFrom: string;
        safetyBackup: string;
      }>("/api/os/backups/restore", {
        method: "POST",
        body: JSON.stringify({ filename }),
      });
      setPendingRestore(null);
      setBanner({
        kind: "ok",
        text: `Database dipulihkan dari ${res.restoredFrom}. Salinan pengaman: ${res.safetyBackup}.`,
      });
      await runPostRestoreRefresh(onSessionRefresh, loadAdminData);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memulihkan database dari backup.",
      });
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="ov-module">
      <div className="heading">
        <h1>Pengaturan</h1>
        <div className="ov-pills">
          {TABS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="ov-pill"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <Banner message={banner} onClose={() => setBanner(null)} />

      {tab === "prices" ? (
        <section className="ov-panel">
          <header>
            <h2>Harga Layanan</h2>
          </header>
          <div className="surface ov-form-surface">
            <p className="ov-hint">
              Harga baru dipakai untuk pekerjaan yang masuk setelah disimpan.
              Invoice yang sudah ada tidak berubah. Nama layanan dikunci karena
              dipakai oleh formulir reservasi di website.
            </p>
            <p className="ov-hint">
              Nonaktif berarti staf tidak bisa memilihnya untuk mobil yang
              datang langsung. Formulir website tetap menampilkannya, dan
              permintaannya memakai harga serta durasi ini.
            </p>
            {services.length === 0 ? (
              <p className="empty">Belum ada layanan.</p>
            ) : (
              <div className="ov-stack">
                {services.map((service) => (
                  <ServiceForm
                    key={serviceKey(service)}
                    service={service}
                    onSaved={onServiceSaved}
                    onMessage={setBanner}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : loading && !loaded ? (
        <p className="empty">
          Memuat manajemen akun, backup, dan jejak audit...
        </p>
      ) : !loaded ? (
        <div className="ov-actions">
          <button
            className="ov-btn"
            type="button"
            onClick={() => void loadAdminData()}
          >
            Coba Lagi
          </button>
        </div>
      ) : tab === "users" ? (
        <>
          <section className="ov-panel">
            <header>
              <h2>Akun Staf ({users.length})</h2>
            </header>
            <div className="surface ov-form-surface">
              <p className="ov-hint">
                Akun yang dinonaktifkan segera kehilangan akses pada seluruh
                sesi aktif. Jika seseorang lupa kata sandi, buat yang baru
                dengan Atur Kata Sandi.
              </p>
              <ul className="ov-readonly-lines ov-lines-wrap">
                {users.map((u) => (
                  <li key={u.id}>
                    <div>
                      <strong>{u.name}</strong>
                      <br />
                      <small>
                        {u.email} · {ROLE_LABELS[u.role]}
                      </small>
                    </div>
                    <div className="ov-pay-right">
                      <span className={`ov-chip${u.active ? " ok" : ""}`}>
                        {u.active ? "Aktif" : "Nonaktif"}
                      </span>
                      {u.id !== currentUser.id && (
                        <button
                          className="ov-btn ov-btn-sm"
                          type="button"
                          aria-expanded={passwordFor === u.id}
                          onClick={() =>
                            setPasswordFor(passwordFor === u.id ? null : u.id)
                          }
                        >
                          Atur Kata Sandi
                        </button>
                      )}
                      <button
                        className="ov-btn ov-btn-sm"
                        type="button"
                        disabled={u.id === currentUser.id}
                        onClick={() => void handleToggleActive(u)}
                      >
                        {u.id === currentUser.id
                          ? "Akun Anda"
                          : u.active
                            ? "Nonaktifkan"
                            : "Aktifkan"}
                      </button>
                    </div>
                    {passwordFor === u.id && (
                      <PasswordResetForm
                        target={u}
                        onDone={() => {
                          setPasswordFor(null);
                          void loadAdminData();
                        }}
                        onCancel={() => setPasswordFor(null)}
                        onMessage={setBanner}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <section className="ov-panel">
            <header>
              <h2>Akun Baru</h2>
            </header>
            <div className="surface ov-form-surface">
              <form className="ov-form-grid" onSubmit={handleCreateUser}>
                <label className="ov-field">
                  <span>Nama Staf</span>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nama lengkap"
                  />
                </label>
                <label className="ov-field">
                  <span>Email Staf</span>
                  <input
                    type="email"
                    required
                    autoComplete="off"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                  />
                </label>
                <label className="ov-field">
                  <span>Peran</span>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                  >
                    <option value="staff">{ROLE_LABELS.staff}</option>
                    <option value="technician">{ROLE_LABELS.technician}</option>
                    <option value="owner">{ROLE_LABELS.owner}</option>
                  </select>
                </label>
                <label className="ov-field">
                  <span>Kata Sandi (min. 10 karakter)</span>
                  <input
                    type="password"
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </label>
                <div className="ov-actions ov-span-2">
                  <button
                    className="primary"
                    type="submit"
                    disabled={creatingUser}
                  >
                    {creatingUser ? "Menyimpan..." : "Tambah Akun Staf"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </>
      ) : tab === "backups" ? (
        <section className="ov-panel">
          <header>
            <h2>Backup &amp; Pemulihan Data</h2>
            <button
              className="ov-btn ov-btn-sm"
              type="button"
              disabled={creatingBackup}
              onClick={() => void handleCreateBackup()}
            >
              {creatingBackup ? "Membuat Backup..." : "Buat Backup Sekarang"}
            </button>
          </header>
          <div className="surface ov-form-surface">
            <p className="ov-hint">
              Snapshot diverifikasi integritasnya sebelum pemulihan dan
              menyimpan salinan pengaman otomatis.
            </p>
            {pendingRestore && (
              <div className="ov-danger-box ov-filter-row">
                <strong>Konfirmasi Pemulihan Database</strong>
                <span>
                  Semua data akan kembali ke isi snapshot{" "}
                  <span className="ov-mono">{pendingRestore}</span>. Salinan
                  pengaman kondisi saat ini disimpan terlebih dahulu.
                </span>
                <div className="ov-actions">
                  <button
                    className="primary"
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore(pendingRestore)}
                  >
                    {restoring ? "Memulihkan..." : "Ya, Pulihkan Snapshot"}
                  </button>
                  <button
                    className="ov-btn"
                    type="button"
                    disabled={restoring}
                    onClick={() => setPendingRestore(null)}
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
            {backups.length === 0 ? (
              <p className="empty">Belum ada snapshot backup tersimpan.</p>
            ) : (
              <ul className="ov-readonly-lines ov-lines-wrap">
                {backups.map((b) => (
                  <li key={b.filename}>
                    <div>
                      <strong className="ov-wrap">{b.filename}</strong>
                      <br />
                      <small>
                        {formatBytes(b.bytes)} · {formatWibDisplay(b.createdAt)}
                      </small>
                    </div>
                    <button
                      className="ov-btn ov-btn-sm"
                      type="button"
                      disabled={restoring}
                      aria-label={`Pulihkan ${b.filename}`}
                      onClick={() => setPendingRestore(b.filename)}
                    >
                      Pulihkan
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : (
        <>
          <section className="ov-panel">
            <header>
              <h2>Jejak Audit Terbaru</h2>
              <button
                className="ov-btn ov-btn-sm"
                type="button"
                disabled={loading}
                onClick={() => void loadAdminData()}
              >
                Muat Ulang
              </button>
            </header>
            <div className="surface ov-form-surface">
              {logs.length === 0 ? (
                <p className="empty">Belum ada catatan audit.</p>
              ) : (
                <ul className="ov-readonly-lines ov-lines-wrap">
                  {logs.map((entry) => (
                    <li key={entry.id}>
                      <div>
                        <strong className="ov-wrap">{entry.action}</strong>
                        <br />
                        <small className="ov-wrap">
                          {entry.actor_email || entry.actor_role} ·{" "}
                          {entry.entity_type}:{entry.entity_id.slice(0, 18)}
                        </small>
                        <br />
                        <small className="ov-wrap">{entry.metadata_json}</small>
                      </div>
                      <small>{formatWibDisplay(entry.created_at)}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
          <section className="ov-panel">
            <header>
              <h2>Log Asisten AI</h2>
            </header>
            <div className="surface ov-form-surface">
              <p className="ov-hint">
                Mencatat peran, jenis pertanyaan, hasil, pemakaian token, dan
                waktu jawab tanpa menyimpan teks pertanyaan atau data pelanggan.
              </p>
              {agentLogs.length === 0 ? (
                <p className="empty">Belum ada aktivitas asisten tercatat.</p>
              ) : (
                <ul className="ov-readonly-lines ov-lines-wrap">
                  {agentLogs.map((entry) => (
                    <li key={entry.id}>
                      <div>
                        <strong className="ov-wrap">
                          {entry.intent_category} · {entry.outcome}
                        </strong>
                        <br />
                        <small className="ov-wrap">
                          {entry.actor_email || entry.actor_role} ·{" "}
                          {entry.tools_called_json}
                        </small>
                        <br />
                        <small className="ov-wrap">
                          {entry.provider} / {entry.model} ·{" "}
                          {entry.prompt_tokens + entry.completion_tokens} token
                          · {entry.latency_ms} ms
                        </small>
                      </div>
                      <small>{formatWibDisplay(entry.created_at)}</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
