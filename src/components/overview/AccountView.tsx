import type React from "react";
import { useState } from "react";
import { Banner, type BannerMessage } from "./Banner";
import { type AuthUser, OsApiError, osFetch } from "./api-client";
import { ROLE_LABELS } from "./labels";

const FIELDS = [
  {
    key: "currentPassword",
    label: "Kata Sandi Saat Ini",
    autoComplete: "current-password",
  },
  {
    key: "newPassword",
    label: "Kata Sandi Baru (min. 10 karakter)",
    autoComplete: "new-password",
  },
  {
    key: "repeatedPassword",
    label: "Ulangi Kata Sandi Baru",
    autoComplete: "new-password",
  },
] as const;

const EMPTY_VALUES = {
  currentPassword: "",
  newPassword: "",
  repeatedPassword: "",
};

export function AccountView({
  user,
  onSignOut,
}: {
  user: AuthUser;
  onSignOut: () => Promise<void>;
}) {
  const [values, setValues] = useState(EMPTY_VALUES);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [banner, setBanner] = useState<BannerMessage | null>(null);

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBanner(null);
    if (values.newPassword !== values.repeatedPassword) {
      setBanner({ kind: "err", text: "Kata sandi baru tidak sama." });
      return;
    }
    setSaving(true);
    try {
      await osFetch<{ ok: boolean }>("/api/os/auth/password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        }),
      });
      setValues(EMPTY_VALUES);
      setBanner({
        kind: "ok",
        text: "Kata sandi diganti. Perangkat lain yang memakai akun ini sudah dikeluarkan.",
      });
    } catch (err) {
      setBanner({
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
    <div className="ov-module">
      <div className="heading">
        <h1>Akun Saya</h1>
        <button
          className="ov-btn ov-heading-btn"
          type="button"
          disabled={signingOut}
          onClick={() => {
            setSigningOut(true);
            void onSignOut();
          }}
        >
          {signingOut ? "Keluar..." : "Keluar"}
        </button>
      </div>
      <Banner message={banner} onClose={() => setBanner(null)} />
      <section className="ov-panel">
        <header>
          <h2>Profil</h2>
        </header>
        <div className="surface ov-form-surface">
          <div className="ov-meta-grid">
            <div>
              <small>Nama</small>
              <strong>{user.name}</strong>
            </div>
            <div>
              <small>Peran</small>
              <strong>{ROLE_LABELS[user.role]}</strong>
            </div>
            <div className="ov-span-2">
              <small>Email</small>
              <strong>{user.email}</strong>
            </div>
          </div>
        </div>
      </section>
      <section className="ov-panel">
        <header>
          <h2>Ganti Kata Sandi</h2>
        </header>
        <div className="surface ov-form-surface">
          <form className="ov-form-grid" onSubmit={handleSubmit}>
            {FIELDS.map((field) => (
              <label className="ov-field ov-span-2" key={field.key}>
                <span>{field.label}</span>
                <input
                  type="password"
                  required
                  minLength={field.key === "currentPassword" ? undefined : 10}
                  maxLength={128}
                  autoComplete={field.autoComplete}
                  value={values[field.key]}
                  onChange={(e) =>
                    setValues({ ...values, [field.key]: e.target.value })
                  }
                />
              </label>
            ))}
            <div className="ov-actions ov-span-2">
              <button className="primary" type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Simpan Kata Sandi"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
