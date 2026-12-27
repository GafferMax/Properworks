import type React from "react";
import { useCallback, useEffect, useState } from "react";

import {
  type KnowledgeArticleItem,
  type KnowledgeCategory,
  OsApiError,
  formatWibDisplay,
  osFetch,
} from "./api-client";

interface KnowledgePanelProps {
  permissions: string[];
  initialArticleId?: string | null;
  onClearInitialArticle?: () => void;
}

const CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  sop: "SOP",
  faq: "FAQ / Skrip Nilai",
  menu_price: "Menu & Harga Resmi",
  policy: "Kebijakan",
};

export default function KnowledgePanel({
  permissions,
  initialArticleId,
  onClearInitialArticle,
}: KnowledgePanelProps) {
  const canWrite = permissions.includes("knowledge:write");

  const [articles, setArticles] = useState<KnowledgeArticleItem[]>([]);
  const [focusedArticleId, setFocusedArticleId] = useState<string | null>(
    initialArticleId || null,
  );
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [cSlug, setCSlug] = useState("");
  const [cCategory, setCCategory] = useState<KnowledgeCategory>("sop");
  const [cTitle, setCTitle] = useState("");
  const [cVersion, setCVersion] = useState("1.0");
  const [cContent, setCContent] = useState("");
  const [cVerified, setCVerified] = useState(false);
  const [saving, setSaving] = useState(false);

  // Edit form state
  const [eTitle, setETitle] = useState("");
  const [eVersion, setEVersion] = useState("");
  const [eContent, setEContent] = useState("");
  const [eVerified, setEVerified] = useState(false);
  const [eActive, setEActive] = useState(true);

  const loadArticles = useCallback(async (q: string, cat: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (cat) params.set("category", cat);
      const suffix = params.toString() ? `?${params.toString()}` : "";
      const res = await osFetch<{ articles: KnowledgeArticleItem[] }>(
        `/api/os/knowledge${suffix}`,
      );
      setArticles(res.articles);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat Knowledge Base.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadArticles("", "");
  }, [loadArticles]);

  useEffect(() => {
    if (!initialArticleId) return;
    setFocusedArticleId(initialArticleId);
    onClearInitialArticle?.();
  }, [initialArticleId, onClearInitialArticle]);

  useEffect(() => {
    if (!focusedArticleId || loading) return;
    const el = document.getElementById(`kb-article-${focusedArticleId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [focusedArticleId, loading]);

  function startEdit(article: KnowledgeArticleItem) {
    setEditingId(article.id);
    setETitle(article.title);
    setEVersion(article.version);
    setEContent(article.content);
    setEVerified(article.verified_by_pic);
    setEActive(article.active);
    setShowCreate(false);
    setBanner(null);
  }

  async function handleSearch(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBanner(null);
    await loadArticles(searchQuery, categoryFilter);
  }

  async function handleCreate(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBanner(null);
    setSaving(true);
    try {
      await osFetch<{ article: KnowledgeArticleItem }>("/api/os/knowledge", {
        method: "POST",
        body: JSON.stringify({
          slug: cSlug.trim(),
          category: cCategory,
          title: cTitle.trim(),
          version: cVersion.trim(),
          content: cContent.trim(),
          verifiedByPic: cVerified,
        }),
      });
      setCSlug("");
      setCTitle("");
      setCVersion("1.0");
      setCContent("");
      setCVerified(false);
      setShowCreate(false);
      setBanner({
        kind: "success",
        text: "Artikel Knowledge Base berhasil dibuat.",
      });
      await loadArticles(searchQuery, categoryFilter);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menyimpan artikel Knowledge Base.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId) return;
    setBanner(null);
    setSaving(true);
    try {
      await osFetch<{ article: KnowledgeArticleItem }>(
        `/api/os/knowledge/${encodeURIComponent(editingId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            title: eTitle.trim(),
            version: eVersion.trim(),
            content: eContent.trim(),
            verifiedByPic: eVerified,
            active: eActive,
          }),
        },
      );
      setEditingId(null);
      setBanner({
        kind: "success",
        text: "Artikel Knowledge Base berhasil diperbarui.",
      });
      await loadArticles(searchQuery, categoryFilter);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memperbarui artikel Knowledge Base.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-[1.5rem]">
      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem]">
        <div className="flex flex-wrap items-start justify-between gap-[0.75rem]">
          <div>
            <h2 className="text-[1.375rem] font-semibold text-white">
              Knowledge Base (SOP, FAQ &amp; Kebijakan Resmi)
            </h2>
            <p className="mt-[0.3125rem] text-[0.9375rem] text-white/70">
              Sumber resmi internal yang dibaca AI Agent. Draf awal berasal dari
              jawaban klien 27 Des 2026 dan menunggu validasi PIC pada G2.
            </p>
          </div>
          {canWrite ? (
            <button
              type="button"
              onClick={() => {
                setShowCreate((prev) => !prev);
                setEditingId(null);
                setBanner(null);
              }}
              className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[0.9375rem] py-[0.5rem] text-[0.875rem] font-semibold text-black transition hover:bg-[#f4ff5c]"
            >
              {showCreate ? "Tutup Form" : "+ Artikel Baru"}
            </button>
          ) : null}
        </div>

        {banner ? (
          <div
            role={banner.kind === "error" ? "alert" : "status"}
            className={`mt-[1rem] rounded-[0.3125rem] border px-[0.875rem] py-[0.625rem] text-[0.875rem] ${
              banner.kind === "error"
                ? "border-red-400/40 bg-red-500/15 text-red-100"
                : "border-[#eaff00]/40 bg-[#eaff00]/10 text-[#f3ff9c]"
            }`}
          >
            {banner.text}
          </div>
        ) : null}

        <form
          onSubmit={handleSearch}
          className="mt-[1.125rem] flex flex-wrap items-center gap-[0.625rem]"
        >
          <input
            type="search"
            aria-label="Cari SOP atau FAQ"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari SOP coating, wash, keberatan mahal..."
            className="pw-input min-w-[15rem] flex-1"
          />
          <select
            aria-label="Filter kategori"
            value={categoryFilter}
            onChange={(e) => {
              const next = e.target.value;
              setCategoryFilter(next);
              void loadArticles(searchQuery, next);
            }}
            className="pw-input w-auto"
          >
            <option value="">Semua Kategori</option>
            <option value="sop">SOP</option>
            <option value="faq">FAQ / Skrip Nilai</option>
            <option value="menu_price">Menu &amp; Harga Resmi</option>
            <option value="policy">Kebijakan</option>
          </select>
          <button
            type="submit"
            className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/10 px-[0.9375rem] py-[0.5625rem] text-[0.875rem] font-medium text-white hover:border-[#eaff00] hover:text-[#eaff00]"
          >
            Cari
          </button>
          {searchQuery || categoryFilter ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setCategoryFilter("");
                void loadArticles("", "");
              }}
              className="cursor-pointer rounded-[0.25rem] border border-white/10 px-[0.75rem] py-[0.5625rem] text-[0.875rem] text-white/70 hover:text-white"
            >
              Reset
            </button>
          ) : null}
        </form>
      </section>

      {canWrite && showCreate ? (
        <section className="rounded-[0.5rem] border border-[#eaff00]/30 bg-[#121215] p-[1.5rem]">
          <h3 className="text-[1.125rem] font-semibold text-white">
            Buat Artikel Knowledge Base Baru
          </h3>
          <form
            onSubmit={handleCreate}
            className="mt-[1rem] space-y-[0.875rem]"
          >
            <div className="grid gap-[0.875rem] md:grid-cols-3">
              <div>
                <label
                  htmlFor="kb-c-slug"
                  className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
                >
                  Slug Unik
                </label>
                <input
                  id="kb-c-slug"
                  required
                  value={cSlug}
                  onChange={(e) => setCSlug(e.target.value)}
                  placeholder="sop-coating-qc"
                  className="pw-input font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="kb-c-category"
                  className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
                >
                  Kategori
                </label>
                <select
                  id="kb-c-category"
                  value={cCategory}
                  onChange={(e) =>
                    setCCategory(e.target.value as KnowledgeCategory)
                  }
                  className="pw-input"
                >
                  <option value="sop">SOP</option>
                  <option value="faq">FAQ / Skrip Nilai</option>
                  <option value="menu_price">Menu &amp; Harga Resmi</option>
                  <option value="policy">Kebijakan</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="kb-c-version"
                  className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
                >
                  Versi
                </label>
                <input
                  id="kb-c-version"
                  required
                  value={cVersion}
                  onChange={(e) => setCVersion(e.target.value)}
                  placeholder="1.0"
                  className="pw-input font-mono"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="kb-c-title"
                className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
              >
                Judul Artikel
              </label>
              <input
                id="kb-c-title"
                required
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="Judul SOP atau FAQ resmi"
                className="pw-input"
              />
            </div>
            <div>
              <label
                htmlFor="kb-c-content"
                className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
              >
                Isi Dokumen
              </label>
              <textarea
                id="kb-c-content"
                required
                rows={6}
                value={cContent}
                onChange={(e) => setCContent(e.target.value)}
                placeholder="Tulis prosedur atau jawaban resmi tanpa mengarang harga/garansi belum diverifikasi..."
                className="pw-input"
              />
            </div>
            <label className="flex items-center gap-[0.5rem] text-[0.875rem] text-white/85">
              <input
                type="checkbox"
                checked={cVerified}
                onChange={(e) => setCVerified(e.target.checked)}
              />
              Sudah diverifikasi oleh PIC Properworks
            </label>
            <div className="flex gap-[0.625rem]">
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1rem] py-[0.5313rem] text-[0.875rem] font-semibold text-black disabled:opacity-60"
              >
                {saving ? "Menyimpan..." : "Simpan Artikel"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="cursor-pointer rounded-[0.2813rem] border border-white/15 px-[0.875rem] py-[0.5313rem] text-[0.875rem] text-white/80"
              >
                Batal
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {canWrite && editingId ? (
        <section className="rounded-[0.5rem] border border-sky-400/35 bg-[#121215] p-[1.5rem]">
          <h3 className="text-[1.125rem] font-semibold text-white">
            Edit Artikel Knowledge Base
          </h3>
          <form
            onSubmit={handleUpdate}
            className="mt-[1rem] space-y-[0.875rem]"
          >
            <div className="grid gap-[0.875rem] md:grid-cols-3">
              <div className="md:col-span-2">
                <label
                  htmlFor="kb-e-title"
                  className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
                >
                  Judul
                </label>
                <input
                  id="kb-e-title"
                  required
                  value={eTitle}
                  onChange={(e) => setETitle(e.target.value)}
                  className="pw-input"
                />
              </div>
              <div>
                <label
                  htmlFor="kb-e-version"
                  className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
                >
                  Versi
                </label>
                <input
                  id="kb-e-version"
                  required
                  value={eVersion}
                  onChange={(e) => setEVersion(e.target.value)}
                  className="pw-input font-mono"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="kb-e-content"
                className="mb-[0.3125rem] block text-[0.8125rem] font-semibold text-white/80"
              >
                Isi Dokumen
              </label>
              <textarea
                id="kb-e-content"
                required
                rows={7}
                value={eContent}
                onChange={(e) => setEContent(e.target.value)}
                className="pw-input"
              />
            </div>
            <div className="flex flex-wrap gap-[1.25rem] text-[0.875rem] text-white/85">
              <label className="flex items-center gap-[0.5rem]">
                <input
                  type="checkbox"
                  checked={eVerified}
                  onChange={(e) => setEVerified(e.target.checked)}
                />
                Terverifikasi PIC
              </label>
              <label className="flex items-center gap-[0.5rem]">
                <input
                  type="checkbox"
                  checked={eActive}
                  onChange={(e) => setEActive(e.target.checked)}
                />
                Artikel Aktif
              </label>
            </div>
            <div className="flex gap-[0.625rem]">
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer rounded-[0.2813rem] bg-[#eaff00] px-[1rem] py-[0.5313rem] text-[0.875rem] font-semibold text-black disabled:opacity-60"
              >
                {saving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="cursor-pointer rounded-[0.2813rem] border border-white/15 px-[0.875rem] py-[0.5313rem] text-[0.875rem] text-white/80"
              >
                Batal
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="space-y-[0.875rem]">
        {loading ? (
          <p className="text-[0.9375rem] text-white/65">
            Memuat dokumen Knowledge Base...
          </p>
        ) : articles.length === 0 ? (
          <div className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.5rem] text-[0.9375rem] text-white/65">
            Tidak ada artikel yang cocok dengan pencarian Anda. Konfirmasi ke
            PIC sebelum memberikan informasi baru ke pelanggan.
          </div>
        ) : (
          articles.map((article) => {
            const isFocused = focusedArticleId === article.id;
            return (
              <article
                id={`kb-article-${article.id}`}
                key={article.id}
                className={`rounded-[0.5rem] border bg-[#121215] p-[1.375rem] ${
                  isFocused ? "border-[#eaff00]" : "border-white/10"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-[0.625rem]">
                  <div>
                    <div className="flex flex-wrap items-center gap-[0.5rem]">
                      {isFocused ? (
                        <span className="rounded-[0.1563rem] bg-[#eaff00] px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] font-semibold text-black uppercase">
                          Dirujuk AI Agent
                        </span>
                      ) : null}
                      <span className="rounded-[0.1563rem] border border-white/15 bg-white/5 px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] text-white/80 uppercase">
                        {CATEGORY_LABELS[article.category]}
                      </span>
                      <span className="rounded-[0.1563rem] border border-[#eaff00]/35 bg-[#eaff00]/10 px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] text-[#eaff00]">
                        v{article.version}
                      </span>
                      <span
                        className={`rounded-[0.1563rem] px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] uppercase ${
                          article.verified_by_pic
                            ? "border border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                            : "border border-amber-400/35 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {article.verified_by_pic
                          ? "Terverifikasi PIC"
                          : "Draf — Menunggu G2"}
                      </span>
                      {!article.active ? (
                        <span className="rounded-[0.1563rem] bg-red-500/20 px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] text-red-200 uppercase">
                          Nonaktif
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-[0.625rem] text-[1.125rem] font-semibold text-white">
                      {article.title}
                    </h3>
                    <p className="mt-[0.1875rem] font-mono text-[0.75rem] text-white/50">
                      {article.slug} · Diperbarui:{" "}
                      {formatWibDisplay(article.updated_at)}
                    </p>
                  </div>
                  {canWrite ? (
                    <button
                      type="button"
                      onClick={() => startEdit(article)}
                      className="cursor-pointer rounded-[0.25rem] border border-white/15 bg-white/5 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white/85 hover:border-[#eaff00] hover:text-[#eaff00]"
                    >
                      Edit Versi
                    </button>
                  ) : null}
                </div>
                <pre className="mt-[0.875rem] whitespace-pre-wrap rounded-[0.3125rem] border border-white/5 bg-[#18181c] p-[0.875rem] font-sans text-[0.875rem] leading-[1.6] text-white/85">
                  {article.content}
                </pre>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
