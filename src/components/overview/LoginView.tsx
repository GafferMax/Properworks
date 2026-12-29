import type React from "react";
import { useState } from "react";
import { SITE } from "../../content/properworks";
import { osFetch } from "./api-client";
import { loginErrorText } from "./session";

export function LoginView({
  notice,
  onSignedIn,
}: {
  notice: string | null;
  onSignedIn: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(notice);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Mohon masukkan email dan kata sandi staf.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await osFetch("/api/os/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      onSignedIn();
    } catch (err) {
      setError(loginErrorText(err));
      setSubmitting(false);
    }
  }

  return (
    <main className="ov-login">
      <section>
        <div className="surface">
          <img
            src={SITE.logo.large}
            width={SITE.logo.width}
            height={SITE.logo.height}
            alt=""
          />
          <h1>Properworks OS</h1>
          <p className="ov-hint">
            Masuk menggunakan akun staf terotorisasi untuk mengelola operasional
            workshop.
          </p>
          {error && (
            <div role="alert" className="ov-banner ov-banner-err">
              <span>{error}</span>
            </div>
          )}
          <form onSubmit={handleSubmit} noValidate>
            <label className="ov-field">
              <span>Email Staf</span>
              <input
                name="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="ov-field">
              <span>Kata Sandi</span>
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button className="primary" type="submit" disabled={submitting}>
              {submitting ? "Memverifikasi..." : "Masuk ke Properworks OS"}
            </button>
          </form>
          <footer>
            <span>Zona Waktu: Asia/Jakarta (WIB)</span>
            <a href="/">Kembali ke Web Publik</a>
          </footer>
        </div>
      </section>
    </main>
  );
}
