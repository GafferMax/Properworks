import type React from "react";
import { useCallback, useEffect, useState } from "react";

import AgentPanel from "./AgentPanel";
import BookingsPanel from "./BookingsPanel";
import CustomersPanel from "./CustomersPanel";
import DashboardSummaryPanel from "./DashboardSummaryPanel";
import InvoicesPanel from "./InvoicesPanel";
import KnowledgePanel from "./KnowledgePanel";
import WorkOrdersPanel from "./WorkOrdersPanel";
import {
  type AgentCitationItem,
  type AgentLogEntry,
  type AuditLogEntry,
  type AuthUser,
  type BackupItem,
  type BookingPrefillDraft,
  OsApiError,
  type OsNavSection,
  type ServiceItem,
  type UserRole,
  fetchSessionBootstrap,
  formatBytes,
  formatWibDisplay,
  osFetch,
  runPostRestoreRefresh,
  setUnauthorizedHandler,
} from "./api-client";

interface NavItemConfig {
  id: OsNavSection;
  label: string;
  permission: string;
  phaseHint?: string;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: "dashboard", label: "Dashboard", permission: "dashboard:read" },
  {
    id: "bookings",
    label: "Booking & Kalender",
    permission: "bookings:read",
  },
  {
    id: "customers",
    label: "Pelanggan & Mobil",
    permission: "customers:read",
  },
  {
    id: "work-orders",
    label: "Work Order",
    permission: "work_orders:read",
  },
  {
    id: "invoices",
    label: "Invoice & Bayar",
    permission: "invoices:read",
  },
  {
    id: "knowledge",
    label: "Knowledge Base",
    permission: "knowledge:read",
  },
  {
    id: "agent",
    label: "AI Agent",
    permission: "agent:use",
  },
  {
    id: "settings",
    label: "Pengaturan & Backup",
    permission: "users:manage",
  },
];

const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner",
  staff: "Staf",
  technician: "Teknisi",
};

interface StaffOsAppProps {
  panels?: Partial<Record<OsNavSection, React.ReactNode>>;
}

function LoginScreen({
  onAuthenticated,
}: {
  onAuthenticated: () => Promise<boolean>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Mohon masukkan email dan kata sandi staf.");
      return;
    }

    setSubmitting(true);
    try {
      await osFetch<{ user: AuthUser }>("/api/os/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      await onAuthenticated();
    } catch (err) {
      if (err instanceof OsApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server Properworks OS.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      id="os-main"
      className="flex min-h-dvh items-center justify-center px-[1.25rem] py-[2.5rem]"
    >
      <div className="w-full max-w-[27.5rem] rounded-[0.5rem] border border-white/10 bg-[#121215] p-[2rem] shadow-2xl">
        <div className="mb-[1.5rem]">
          <div className="mb-[0.625rem] inline-flex items-center gap-[0.5rem] rounded-[0.2187rem] border border-[#eaff00]/30 bg-[#eaff00]/10 px-[0.625rem] py-[0.25rem] font-mono text-[0.75rem] tracking-[0.14em] text-[#eaff00] uppercase">
            <span className="h-[0.375rem] w-[0.375rem] rounded-full bg-[#eaff00]" />
            Workspace Internal Staf
          </div>
          <h1 className="text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.02em] text-white">
            Properworks OS
          </h1>
          <p className="mt-[0.5rem] text-[0.9375rem] text-white/70">
            Masuk menggunakan akun staf terotorisasi untuk mengelola operasional
            workshop.
          </p>
        </div>

        <div className="mb-[1.25rem] rounded-[0.3125rem] border border-amber-400/25 bg-amber-500/10 px-[0.875rem] py-[0.625rem] text-[0.8125rem] text-amber-100">
          <strong>DATA DEMO (SINTETIS — Menunggu G2):</strong> Lingkungan ini
          menggunakan data contoh sintetis. Hubungi administrator workshop untuk
          kredensial akun staf Anda.
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-[1.125rem] rounded-[0.3125rem] border border-red-400/40 bg-red-500/15 px-[0.875rem] py-[0.625rem] text-[0.875rem] text-red-100"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-[1rem]" noValidate>
          <div>
            <label
              htmlFor="os-email"
              className="mb-[0.375rem] block text-[0.875rem] font-semibold text-white/85"
            >
              Email Staf
            </label>
            <input
              id="os-email"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@properworks.local"
              className="pw-input"
            />
          </div>

          <div>
            <label
              htmlFor="os-password"
              className="mb-[0.375rem] block text-[0.875rem] font-semibold text-white/85"
            >
              Kata Sandi
            </label>
            <input
              id="os-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi"
              className="pw-input"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1.125rem] py-[0.75rem] text-[1rem] font-semibold text-black transition hover:bg-[#f4ff5c] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Memverifikasi..." : "Masuk ke Properworks OS"}
          </button>
        </form>

        <div className="mt-[1.5rem] flex items-center justify-between border-t border-white/10 pt-[1rem] text-[0.875rem] text-white/65">
          <span>Zona Waktu: Asia/Jakarta (WIB)</span>
          <a
            href="/"
            className="text-white/80 underline-offset-4 transition hover:text-[#eaff00] hover:underline"
          >
            Kembali ke Web Publik
          </a>
        </div>
      </div>
    </main>
  );
}

function SettingsAdminPanel({
  currentUser,
  onSessionRefresh,
}: {
  currentUser: AuthUser;
  onSessionRefresh: () => Promise<boolean>;
}) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [agentLogs, setAgentLogs] = useState<AgentLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("staff");
  const [newPassword, setNewPassword] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);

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
    } catch (err) {
      setBanner({
        kind: "error",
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
      setBanner({ kind: "success", text: "Akun staf baru berhasil dibuat." });
      await loadAdminData();
    } catch (err) {
      setBanner({
        kind: "error",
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
        kind: "success",
        text: `Status akun ${target.email} berhasil diperbarui.`,
      });
      await loadAdminData();
    } catch (err) {
      setBanner({
        kind: "error",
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
        kind: "success",
        text: `Backup dibuat: ${res.backup.filename} (${formatBytes(res.backup.bytes)}).`,
      });
      await loadAdminData();
    } catch (err) {
      setBanner({
        kind: "error",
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
        kind: "success",
        text: `Database dipulihkan dari ${res.restoredFrom}. Salinan pengaman: ${res.safetyBackup}.`,
      });
      await runPostRestoreRefresh(onSessionRefresh, loadAdminData);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memulihkan database dari backup.",
      });
    } finally {
      setRestoring(false);
    }
  }

  if (loading) {
    return (
      <p className="text-[1rem] text-white/70">
        Memuat manajemen akun, backup, dan jejak audit...
      </p>
    );
  }

  return (
    <div className="space-y-[1.5rem]">
      {banner ? (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`rounded-[0.3125rem] border px-[1rem] py-[0.75rem] text-[0.9375rem] ${
            banner.kind === "error"
              ? "border-red-400/40 bg-red-500/15 text-red-100"
              : "border-[#eaff00]/40 bg-[#eaff00]/10 text-[#f3ff9c]"
          }`}
        >
          {banner.text}
        </div>
      ) : null}

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <h2 className="text-[1.25rem] font-semibold text-white">
          Manajemen Akun Staf
        </h2>
        <p className="mt-[0.25rem] text-[0.875rem] text-white/65">
          Akun yang dinonaktifkan segera kehilangan akses pada seluruh sesi
          aktif.
        </p>

        <div className="mt-[1.125rem] overflow-x-auto">
          <table className="w-full border-collapse text-left text-[0.875rem]">
            <thead>
              <tr className="border-b border-white/10 text-white/60">
                <th className="py-[0.625rem] pr-[0.75rem]">Nama</th>
                <th className="py-[0.625rem] pr-[0.75rem]">Email</th>
                <th className="py-[0.625rem] pr-[0.75rem]">Peran</th>
                <th className="py-[0.625rem] pr-[0.75rem]">Status</th>
                <th className="py-[0.625rem] text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <tr
                    key={u.id}
                    className="border-b border-white/5 text-white/90"
                  >
                    <td className="py-[0.6875rem] pr-[0.75rem] font-medium">
                      {u.name}
                    </td>
                    <td className="py-[0.6875rem] pr-[0.75rem] font-mono text-[0.8125rem]">
                      {u.email}
                    </td>
                    <td className="py-[0.6875rem] pr-[0.75rem]">
                      <span className="rounded-[0.1875rem] border border-white/15 bg-white/5 px-[0.5rem] py-[0.1563rem] font-mono text-[0.75rem] uppercase">
                        {ROLE_LABELS[u.role]}
                      </span>
                    </td>
                    <td className="py-[0.6875rem] pr-[0.75rem]">
                      <span
                        className={`rounded-[0.1875rem] px-[0.5rem] py-[0.1563rem] text-[0.8125rem] font-semibold ${
                          u.active
                            ? "bg-emerald-500/20 text-emerald-200"
                            : "bg-red-500/20 text-red-200"
                        }`}
                      >
                        {u.active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="py-[0.6875rem] text-right">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => void handleToggleActive(u)}
                        className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.375rem] text-[0.8125rem] font-medium text-white transition hover:border-[#eaff00] hover:text-[#eaff00] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {isSelf
                          ? "Akun Anda"
                          : u.active
                            ? "Nonaktifkan"
                            : "Aktifkan"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <form
          onSubmit={handleCreateUser}
          className="mt-[1.5rem] grid gap-[0.875rem] border-t border-white/10 pt-[1.25rem] md:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <label
              htmlFor="new-user-name"
              className="mb-[0.3125rem] block text-[0.8125rem] text-white/75"
            >
              Nama Staf
            </label>
            <input
              id="new-user-name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nama lengkap"
              className="pw-input"
            />
          </div>
          <div>
            <label
              htmlFor="new-user-email"
              className="mb-[0.3125rem] block text-[0.8125rem] text-white/75"
            >
              Email Staf
            </label>
            <input
              id="new-user-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="staf@properworks.local"
              className="pw-input"
            />
          </div>
          <div>
            <label
              htmlFor="new-user-role"
              className="mb-[0.3125rem] block text-[0.8125rem] text-white/75"
            >
              Peran
            </label>
            <select
              id="new-user-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="pw-input"
            >
              <option value="staff">Staf</option>
              <option value="technician">Teknisi</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="new-user-password"
              className="mb-[0.3125rem] block text-[0.8125rem] text-white/75"
            >
              Kata Sandi (min. 10 karakter)
            </label>
            <input
              id="new-user-password"
              type="password"
              required
              minLength={10}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 10 karakter"
              className="pw-input"
            />
          </div>
          <div className="md:col-span-2 lg:col-span-4">
            <button
              type="submit"
              disabled={creatingUser}
              className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1.125rem] py-[0.625rem] text-[0.875rem] font-semibold text-black transition hover:bg-[#f4ff5c] disabled:opacity-60"
            >
              {creatingUser ? "Menyimpan..." : "Tambah Akun Staf"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="flex flex-wrap items-center justify-between gap-[0.75rem]">
          <div>
            <h2 className="text-[1.25rem] font-semibold text-white">
              Backup &amp; Restore Database (SQLite)
            </h2>
            <p className="mt-[0.25rem] text-[0.875rem] text-white/65">
              Snapshot diverifikasi integritasnya sebelum pemulihan dan
              menyimpan salinan pengaman otomatis.
            </p>
          </div>
          <button
            type="button"
            disabled={creatingBackup}
            onClick={() => void handleCreateBackup()}
            className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1.125rem] py-[0.625rem] text-[0.875rem] font-semibold text-black transition hover:bg-[#f4ff5c] disabled:opacity-60"
          >
            {creatingBackup ? "Membuat Backup..." : "Buat Backup Sekarang"}
          </button>
        </div>

        {pendingRestore ? (
          <dialog
            open
            aria-labelledby="restore-confirm-title"
            className="static mt-[1.125rem] w-full max-w-none rounded-[0.375rem] border border-amber-400/50 bg-amber-500/15 p-[1.125rem] text-white"
          >
            <h3
              id="restore-confirm-title"
              className="text-[1rem] font-semibold text-amber-100"
            >
              Konfirmasi Pemulihan Database
            </h3>
            <p className="mt-[0.375rem] text-[0.875rem] text-amber-50/90">
              Anda akan memulihkan database dari snapshot{" "}
              <code className="font-mono text-[#eaff00]">{pendingRestore}</code>
              . Salinan pengaman kondisi saat ini akan disimpan terlebih dahulu.
            </p>
            <div className="mt-[0.875rem] flex flex-wrap gap-[0.625rem]">
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore(pendingRestore)}
                className="cursor-pointer rounded-[0.25rem] bg-amber-300 px-[1rem] py-[0.5rem] text-[0.875rem] font-semibold text-black hover:bg-amber-200 disabled:opacity-60"
              >
                {restoring ? "Memulihkan..." : "Ya, Pulihkan Snapshot"}
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
                className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[1rem] py-[0.5rem] text-[0.875rem] text-white hover:border-white/50"
              >
                Batal
              </button>
            </div>
          </dialog>
        ) : null}

        <div className="mt-[1.125rem]">
          {backups.length === 0 ? (
            <p className="text-[0.875rem] text-white/60">
              Belum ada snapshot backup tersimpan.
            </p>
          ) : (
            <ul className="divide-y divide-white/10">
              {backups.map((b) => (
                <li
                  key={b.filename}
                  className="flex flex-wrap items-center justify-between gap-[0.75rem] py-[0.75rem]"
                >
                  <div>
                    <div className="font-mono text-[0.875rem] text-white">
                      {b.filename}
                    </div>
                    <div className="mt-[0.1563rem] text-[0.8125rem] text-white/60">
                      {formatBytes(b.bytes)} · {formatWibDisplay(b.createdAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingRestore(b.filename)}
                    className="cursor-pointer rounded-[0.25rem] border border-white/20 bg-white/5 px-[0.875rem] py-[0.4063rem] text-[0.8125rem] font-medium text-white transition hover:border-amber-300 hover:text-amber-200"
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="flex items-center justify-between gap-[0.75rem]">
          <h2 className="text-[1.25rem] font-semibold text-white">
            Jejak Audit Terbaru
          </h2>
          <button
            type="button"
            onClick={() => void loadAdminData()}
            className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white/85 hover:border-[#eaff00] hover:text-[#eaff00]"
          >
            Muat Ulang
          </button>
        </div>

        <div className="mt-[1rem] overflow-x-auto">
          <table className="w-full border-collapse text-left text-[0.875rem]">
            <thead>
              <tr className="border-b border-white/10 text-white/60">
                <th className="py-[0.5625rem] pr-[0.75rem]">Waktu (WIB)</th>
                <th className="py-[0.5625rem] pr-[0.75rem]">Aktor</th>
                <th className="py-[0.5625rem] pr-[0.75rem]">Aksi</th>
                <th className="py-[0.5625rem] pr-[0.75rem]">Entitas</th>
                <th className="py-[0.5625rem]">Metadata</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-[1rem] text-center text-white/55"
                  >
                    Belum ada catatan audit.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-white/5 text-white/85"
                  >
                    <td className="py-[0.5625rem] pr-[0.75rem] whitespace-nowrap font-mono text-[0.8125rem]">
                      {formatWibDisplay(entry.created_at)}
                    </td>
                    <td className="py-[0.5625rem] pr-[0.75rem]">
                      {entry.actor_email || entry.actor_role}
                    </td>
                    <td className="py-[0.5625rem] pr-[0.75rem] font-mono text-[0.8125rem] text-[#eaff00]">
                      {entry.action}
                    </td>
                    <td className="py-[0.5625rem] pr-[0.75rem] font-mono text-[0.8125rem]">
                      {entry.entity_type}:{entry.entity_id.slice(0, 18)}
                    </td>
                    <td className="max-w-[17.5rem] truncate py-[0.5625rem] font-mono text-[0.75rem] text-white/60">
                      {entry.metadata_json}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="flex items-center justify-between gap-[0.75rem]">
          <div>
            <h2 className="text-[1.25rem] font-semibold text-white">
              Log Aktivitas AI Agent (Bebas PII)
            </h2>
            <p className="mt-[0.2187rem] text-[0.875rem] text-white/60">
              Mencatat peran, intent, tool baca, outcome, penggunaan token, dan
              latensi tanpa menyimpan teks prompt PII atau kredensial.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAdminData()}
            className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white/85 hover:border-[#eaff00] hover:text-[#eaff00]"
          >
            Muat Ulang
          </button>
        </div>

        <div className="mt-[1rem] overflow-x-auto">
          <table className="w-full border-collapse text-left text-[0.8125rem]">
            <thead>
              <tr className="border-b border-white/10 text-white/60">
                <th className="py-[0.5625rem] pr-[0.75rem]">Waktu (WIB)</th>
                <th className="py-[0.5625rem] pr-[0.75rem]">Aktor</th>
                <th className="py-[0.5625rem] pr-[0.75rem]">
                  Intent &amp; Tool
                </th>
                <th className="py-[0.5625rem] pr-[0.75rem]">Outcome</th>
                <th className="py-[0.5625rem] pr-[0.75rem]">
                  Provider / Model
                </th>
                <th className="py-[0.5625rem]">Token / Latensi</th>
              </tr>
            </thead>
            <tbody>
              {agentLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-[1rem] text-center text-white/55"
                  >
                    Belum ada aktivitas AI Agent tercatat.
                  </td>
                </tr>
              ) : (
                agentLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-white/5 text-white/85"
                  >
                    <td className="py-[0.5313rem] pr-[0.75rem] whitespace-nowrap font-mono text-[0.75rem]">
                      {formatWibDisplay(entry.created_at)}
                    </td>
                    <td className="py-[0.5313rem] pr-[0.75rem]">
                      {entry.actor_email || entry.actor_role}
                    </td>
                    <td className="py-[0.5313rem] pr-[0.75rem] font-mono text-[0.75rem]">
                      <span className="text-[#eaff00]">
                        {entry.intent_category}
                      </span>{" "}
                      <span className="text-white/55">
                        {entry.tools_called_json}
                      </span>
                    </td>
                    <td className="py-[0.5313rem] pr-[0.75rem] font-mono text-[0.75rem] uppercase">
                      {entry.outcome}
                    </td>
                    <td className="py-[0.5313rem] pr-[0.75rem] font-mono text-[0.75rem] text-white/70">
                      {entry.provider} / {entry.model}
                    </td>
                    <td className="py-[0.5313rem] font-mono text-[0.75rem] text-white/70">
                      {entry.prompt_tokens + entry.completion_tokens} tok ·{" "}
                      {entry.latency_ms} ms
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function StaffOsApp({ panels }: StaffOsAppProps) {
  const [authState, setAuthState] = useState<
    "loading" | "unauthenticated" | "authenticated"
  >("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [servicesError, setServicesError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<OsNavSection>("dashboard");
  const [bookingPrefill, setBookingPrefill] =
    useState<BookingPrefillDraft | null>(null);
  const [checkInBookingId, setCheckInBookingId] = useState<string | null>(null);
  const [focusedBookingId, setFocusedBookingId] = useState<string | null>(null);
  const [focusedCustomerId, setFocusedCustomerId] = useState<string | null>(
    null,
  );
  const [focusedWorkOrderId, setFocusedWorkOrderId] = useState<string | null>(
    null,
  );
  const [focusedInvoiceId, setFocusedInvoiceId] = useState<string | null>(null);
  const [focusedArticleId, setFocusedArticleId] = useState<string | null>(null);

  const handleSelectRecord = useCallback(
    (section: OsNavSection, recordId: string) => {
      if (section === "bookings") setFocusedBookingId(recordId);
      else if (section === "customers") setFocusedCustomerId(recordId);
      else if (section === "work-orders") setFocusedWorkOrderId(recordId);
      else if (section === "invoices") setFocusedInvoiceId(recordId);
      else if (section === "knowledge") setFocusedArticleId(recordId);
      setActiveSection(section);
    },
    [],
  );

  const handleSelectCitation = useCallback(
    (citation: AgentCitationItem) => {
      handleSelectRecord(citation.routeSection, citation.id);
    },
    [handleSelectRecord],
  );

  const loadSession = useCallback(async (): Promise<boolean> => {
    const result = await fetchSessionBootstrap();
    setUser(result.user);
    setPermissions(result.permissions);
    setServices(result.services);
    setServicesError(result.servicesError);
    setAuthState(result.authenticated ? "authenticated" : "unauthenticated");
    if (
      result.authenticated &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("next") === "overview"
    ) {
      window.location.replace("/dashboard/overview/");
    }
    return result.authenticated;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setPermissions([]);
      setAuthState("unauthenticated");
    });
    void loadSession();
    return () => setUnauthorizedHandler(null);
  }, [loadSession]);

  async function handleLogout() {
    try {
      await osFetch<{ ok: boolean }>("/api/os/auth/logout", { method: "POST" });
    } catch {
      // Clear local session state even if server already expired the session.
    }
    setUser(null);
    setPermissions([]);
    setServices([]);
    setActiveSection("dashboard");
    setAuthState("unauthenticated");
  }

  if (authState === "loading") {
    return (
      <main
        id="os-main"
        className="flex min-h-dvh items-center justify-center p-[1.25rem]"
      >
        <p className="font-mono text-[0.9375rem] text-white/75">
          Memuat sesi Properworks OS...
        </p>
      </main>
    );
  }

  if (authState === "unauthenticated" || !user) {
    return <LoginScreen onAuthenticated={loadSession} />;
  }

  const visibleNav = NAV_ITEMS.filter((item) =>
    permissions.includes(item.permission),
  );
  const currentNavItem =
    visibleNav.find((item) => item.id === activeSection) || visibleNav[0];
  const resolvedSection = currentNavItem?.id || "dashboard";

  function renderActivePanel() {
    if (panels?.[resolvedSection]) {
      return panels[resolvedSection];
    }
    if (resolvedSection === "dashboard" && user) {
      return (
        <DashboardSummaryPanel
          user={user}
          services={services}
          servicesError={servicesError}
          onRetryServices={() => void loadSession()}
          onNavigate={setActiveSection}
          onSelectRecord={handleSelectRecord}
        />
      );
    }
    if (resolvedSection === "bookings" && user) {
      return (
        <BookingsPanel
          user={user}
          permissions={permissions}
          services={services}
          prefillDraft={bookingPrefill}
          onClearPrefill={() => setBookingPrefill(null)}
          initialBookingId={focusedBookingId}
          onClearInitialBooking={() => setFocusedBookingId(null)}
          onOpenCheckIn={(bookingId) => {
            setCheckInBookingId(bookingId);
            setActiveSection("work-orders");
          }}
        />
      );
    }
    if (resolvedSection === "customers" && user) {
      return (
        <CustomersPanel
          user={user}
          permissions={permissions}
          initialCustomerId={focusedCustomerId}
          onClearInitialCustomer={() => setFocusedCustomerId(null)}
        />
      );
    }
    if (resolvedSection === "work-orders" && user) {
      return (
        <WorkOrdersPanel
          user={user}
          permissions={permissions}
          services={services}
          initialBookingId={checkInBookingId}
          onClearInitialBooking={() => setCheckInBookingId(null)}
          initialWorkOrderId={focusedWorkOrderId}
          onClearInitialWorkOrder={() => setFocusedWorkOrderId(null)}
          onOpenInvoice={(invoiceId) => {
            if (invoiceId) {
              setFocusedInvoiceId(invoiceId);
              setActiveSection("invoices");
            }
          }}
        />
      );
    }
    if (resolvedSection === "invoices" && user) {
      return (
        <InvoicesPanel
          user={user}
          permissions={permissions}
          initialInvoiceId={focusedInvoiceId}
          onClearInitialInvoice={() => setFocusedInvoiceId(null)}
        />
      );
    }
    if (resolvedSection === "knowledge" && user) {
      return (
        <KnowledgePanel
          permissions={permissions}
          initialArticleId={focusedArticleId}
          onClearInitialArticle={() => setFocusedArticleId(null)}
        />
      );
    }
    if (resolvedSection === "agent" && user) {
      return (
        <AgentPanel
          onNavigate={setActiveSection}
          onSelectCitation={handleSelectCitation}
          onApplyBookingDraft={(draft) => {
            setBookingPrefill(draft);
            setActiveSection("bookings");
          }}
        />
      );
    }
    if (resolvedSection === "settings" && user) {
      return (
        <SettingsAdminPanel currentUser={user} onSessionRefresh={loadSession} />
      );
    }
    const meta = NAV_ITEMS.find((item) => item.id === resolvedSection);
    return (
      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.75rem]">
        <span className="rounded-[0.1875rem] border border-[#eaff00]/30 bg-[#eaff00]/10 px-[0.5625rem] py-[0.1875rem] font-mono text-[0.75rem] text-[#eaff00] uppercase">
          {meta?.phaseHint || "Terjadwal"}
        </span>
        <h2 className="mt-[0.75rem] text-[1.375rem] font-semibold text-white">
          {meta?.label || "Modul"}
        </h2>
        <p className="mt-[0.375rem] text-[1rem] text-white/70">
          Slot modul ini disiapkan untuk diaktifkan pada{" "}
          {meta?.phaseHint || "fase berikutnya"} tanpa mengubah fondasi
          autentikasi dan RBAC.
        </p>
      </section>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#0b0b0c] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0f0f12]/95 px-[1.5rem] py-[0.875rem] backdrop-blur">
        <div className="mx-auto flex max-w-[90rem] flex-wrap items-center justify-between gap-[0.875rem]">
          <div className="flex items-center gap-[0.75rem]">
            <span className="h-[0.5625rem] w-[0.5625rem] rounded-full bg-[#eaff00]" />
            <span className="text-[1.125rem] font-semibold tracking-[-0.01em] text-white">
              Properworks OS
            </span>
            <span className="rounded-[0.1875rem] border border-white/15 bg-white/5 px-[0.5rem] py-[0.1563rem] font-mono text-[0.75rem] text-[#eaff00] uppercase">
              {ROLE_LABELS[user.role]}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-[0.75rem]">
            <span className="text-[0.875rem] text-white/70">{user.email}</span>
            <a
              href="/dashboard/overview/"
              className="rounded-[0.25rem] border border-white/15 px-[0.75rem] py-[0.4063rem] text-[0.875rem] text-white/85 transition hover:border-[#eaff00] hover:text-[#eaff00]"
            >
              Dashboard Baru
            </a>
            <a
              href="/"
              className="rounded-[0.25rem] border border-white/15 px-[0.75rem] py-[0.4063rem] text-[0.875rem] text-white/85 transition hover:border-[#eaff00] hover:text-[#eaff00]"
            >
              Kembali ke Web Publik
            </a>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="cursor-pointer rounded-[0.25rem] bg-white/10 px-[0.875rem] py-[0.4063rem] text-[0.875rem] font-semibold text-white transition hover:bg-red-500/30 hover:text-red-100"
            >
              Keluar
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-[1.5rem] px-[1.5rem] py-[1.5rem] lg:flex-row">
        <aside className="w-full shrink-0 lg:w-[16.25rem]">
          <nav
            aria-label="Navigasi Properworks OS"
            className="flex flex-row flex-wrap gap-[0.375rem] lg:flex-col"
          >
            {visibleNav.map((item) => {
              const isActive = item.id === resolvedSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setActiveSection(item.id)}
                  className={`flex shrink-0 cursor-pointer items-center justify-between rounded-[0.3125rem] px-[0.875rem] py-[0.6563rem] text-left text-[0.9375rem] font-medium transition ${
                    isActive
                      ? "bg-[#eaff00] font-semibold text-black"
                      : "border border-white/10 bg-[#121215] text-white/80 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <span>{item.label}</span>
                  {item.phaseHint ? (
                    <span
                      className={`ml-[0.5rem] font-mono text-[0.75rem] uppercase ${
                        isActive ? "text-black/70" : "text-white/45"
                      }`}
                    >
                      {item.phaseHint}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        <main id="os-main" className="min-w-0 flex-1">
          {renderActivePanel()}
        </main>
      </div>
    </div>
  );
}
