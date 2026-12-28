import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "./Icon";
import {
  type KnowledgeArticleItem,
  type KnowledgeCategory,
  OsApiError,
  formatWibDisplay,
  osFetch,
} from "./api-client";

interface Props {
  permissions: string[];
  search: string;
}

const CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  sop: "SOP",
  faq: "FAQ",
  menu_price: "Menu & Harga",
  policy: "Kebijakan",
};

export function KnowledgeView({ permissions, search }: Props) {
  const canWrite = permissions.includes("knowledge:write");

  const [articles, setArticles] = useState<KnowledgeArticleItem[]>([]);
  const [category, setCategory] = useState<"all" | KnowledgeCategory>("all");
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [slug, setSlug] = useState("");
  const [newCategory, setNewCategory] = useState<KnowledgeCategory>("sop");
  const [title, setTitle] = useState("");
  const [version, setVersion] = useState("v1.0");
  const [content, setContent] = useState("");
  const [verifiedByPic, setVerifiedByPic] = useState(false);
  const [saving, setSaving] = useState(false);

  // Edit state for selected article
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editVersion, setEditVersion] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editVerified, setEditVerified] = useState(false);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await osFetch<{ articles: KnowledgeArticleItem[] }>(
        "/api/os/knowledge",
        { cache: "no-store" },
      );
      setArticles(res.articles);
      setSelectedId((prev) => prev || res.articles[0]?.id || null);
    } catch (err) {
      setBanner({
        kind: "err",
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
    void loadArticles();
  }, [loadArticles]);

  const term = search.trim().toLowerCase();
  const visibleArticles = articles.filter((art) => {
    if (category !== "all" && art.category !== category) return false;
    if (!term) return true;
    return `${art.title} ${art.slug} ${art.content}`
      .toLowerCase()
      .includes(term);
  });

  const selected =
    articles.find((a) => a.id === selectedId) || visibleArticles[0] || null;

  function beginEdit(article: KnowledgeArticleItem) {
    setEditTitle(article.title);
    setEditVersion(article.version);
    setEditContent(article.content);
    setEditVerified(article.verified_by_pic);
    setEditing(true);
  }

  async function handleCreate(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setBanner(null);
    setSaving(true);
    try {
      const res = await osFetch<{ article: KnowledgeArticleItem }>(
        "/api/os/knowledge",
        {
          method: "POST",
          body: JSON.stringify({
            slug: slug.trim().toLowerCase(),
            category: newCategory,
            title: title.trim(),
            version: version.trim(),
            content: content.trim(),
            verifiedByPic,
          }),
        },
      );
      setSlug("");
      setTitle("");
      setVersion("v1.0");
      setContent("");
      setVerifiedByPic(false);
      setShowCreate(false);
      setBanner({
        kind: "ok",
        text: `Artikel "${res.article.title}" berhasil ditambahkan ke Knowledge Base.`,
      });
      await loadArticles();
      setSelectedId(res.article.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal membuat artikel knowledge.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    setBanner(null);
    setSaving(true);
    try {
      await osFetch(`/api/os/knowledge/${encodeURIComponent(selected.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editTitle.trim(),
          version: editVersion.trim(),
          content: editContent.trim(),
          verifiedByPic: editVerified,
        }),
      });
      setEditing(false);
      setBanner({
        kind: "ok",
        text: `Artikel "${editTitle.trim()}" berhasil diperbarui.`,
      });
      await loadArticles();
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memperbarui artikel knowledge.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ov-module">
      <div className="heading">
        <h1>Knowledge Base &amp; SOP PIC</h1>
        <div className="ov-pills">
          {(
            [
              ["all", "Semua"],
              ["sop", "SOP"],
              ["faq", "FAQ"],
              ["menu_price", "Menu & Harga"],
              ["policy", "Kebijakan"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="ov-pill"
              aria-pressed={category === id}
              onClick={() => setCategory(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {canWrite && (
          <button
            type="button"
            className="primary"
            onClick={() => setShowCreate((v) => !v)}
          >
            <Icon name="plus" size={18} />
            {showCreate ? "Tutup Form" : "Tambah Artikel"}
          </button>
        )}
      </div>

      {banner && (
        <div
          role={banner.kind === "err" ? "alert" : "status"}
          className={`ov-banner ov-banner-${banner.kind}`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            aria-label="Tutup pesan"
            onClick={() => setBanner(null)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {showCreate && canWrite && (
        <section className="ov-panel">
          <header>
            <h2>Tambah Artikel SOP / FAQ Resmi (Owner / PIC)</h2>
          </header>
          <div className="surface ov-form-surface">
            <form onSubmit={handleCreate} className="ov-form-grid">
              <label className="ov-field">
                <span>Slug Unik *</span>
                <input
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="sop-coating-resmi"
                />
                <small className="ov-hint">
                  Panduan perawatan di ringkasan servis memakai slug
                  perawatan-pw-wash, perawatan-pw-detail, perawatan-pw-coat,
                  atau perawatan-pw-ppf.
                </small>
              </label>
              <label className="ov-field">
                <span>Kategori *</span>
                <select
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as KnowledgeCategory)
                  }
                >
                  {(
                    Object.entries(CATEGORY_LABELS) as Array<
                      [KnowledgeCategory, string]
                    >
                  ).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ov-field">
                <span>Judul Artikel *</span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Daftar Harga Resmi Layanan Properworks"
                />
              </label>
              <label className="ov-field">
                <span>Versi *</span>
                <input
                  type="text"
                  required
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="v1.0"
                />
              </label>
              <label className="ov-field ov-span-2">
                <span>Konten Lengkap *</span>
                <textarea
                  rows={5}
                  required
                  className="ov-textarea"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Tulis isi SOP, FAQ, atau daftar harga resmi yang diverifikasi PIC..."
                />
              </label>
              <label className="ov-check-row ov-span-2">
                <input
                  type="checkbox"
                  checked={verifiedByPic}
                  onChange={(e) => setVerifiedByPic(e.target.checked)}
                />
                <span>Sudah diverifikasi &amp; disetujui PIC (G2)</span>
              </label>
              <div className="ov-actions ov-span-2">
                <button type="submit" className="primary" disabled={saving}>
                  {saving ? "Menyimpan..." : "Simpan Artikel"}
                </button>
                <button
                  type="button"
                  className="ov-btn"
                  onClick={() => setShowCreate(false)}
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      <div className="ov-split">
        <section className="ov-list-pane">
          <header>
            <h2>Daftar Dokumen ({visibleArticles.length})</h2>
          </header>
          <div className="surface ov-list-surface">
            {loading ? (
              <p className="empty">Memuat Knowledge Base...</p>
            ) : visibleArticles.length === 0 ? (
              <p className="empty">Belum ada artikel yang cocok.</p>
            ) : (
              <ul className="ov-cards">
                {visibleArticles.map((art) => (
                  <li key={art.id}>
                    <button
                      type="button"
                      className={`ov-card ${selected?.id === art.id ? "is-active" : ""}`}
                      onClick={() => {
                        setSelectedId(art.id);
                        setEditing(false);
                      }}
                    >
                      <div className="ov-card-top">
                        <span className="ov-mono">
                          {CATEGORY_LABELS[art.category]} · {art.version}
                        </span>
                        <span
                          className={`ov-chip ${art.verified_by_pic ? "ok" : ""}`}
                        >
                          {art.verified_by_pic
                            ? "Terverifikasi PIC"
                            : "Draf G2"}
                        </span>
                      </div>
                      <strong className="ov-card-title">{art.title}</strong>
                      <div className="ov-card-meta">
                        <span>{art.slug}</span>
                        <span>{formatWibDisplay(art.updated_at)}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="ov-detail-pane">
          <header>
            <h2>{selected ? selected.title : "Isi Artikel"}</h2>
            {canWrite && selected && !editing && (
              <button
                type="button"
                className="ov-btn ov-btn-sm"
                onClick={() => beginEdit(selected)}
              >
                Edit Artikel
              </button>
            )}
          </header>
          <div className="surface ov-detail-surface">
            {!selected ? (
              <p className="empty">Pilih artikel di sisi kiri untuk membaca.</p>
            ) : editing && canWrite ? (
              <form onSubmit={handleUpdate} className="ov-form-grid">
                <label className="ov-field">
                  <span>Judul *</span>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                </label>
                <label className="ov-field">
                  <span>Versi *</span>
                  <input
                    type="text"
                    required
                    value={editVersion}
                    onChange={(e) => setEditVersion(e.target.value)}
                  />
                </label>
                <label className="ov-field ov-span-2">
                  <span>Konten *</span>
                  <textarea
                    rows={8}
                    required
                    className="ov-textarea"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                  />
                </label>
                <label className="ov-check-row ov-span-2">
                  <input
                    type="checkbox"
                    checked={editVerified}
                    onChange={(e) => setEditVerified(e.target.checked)}
                  />
                  <span>Terverifikasi PIC (G2)</span>
                </label>
                <div className="ov-actions ov-span-2">
                  <button type="submit" className="primary" disabled={saving}>
                    {saving ? "Menyimpan..." : "Simpan Perubahan"}
                  </button>
                  <button
                    type="button"
                    className="ov-btn"
                    onClick={() => setEditing(false)}
                  >
                    Batal
                  </button>
                </div>
              </form>
            ) : (
              <div className="ov-detail-body">
                <div className="ov-detail-head">
                  <div>
                    <span className="ov-mono">
                      {selected.slug} · {CATEGORY_LABELS[selected.category]} ·{" "}
                      {selected.version}
                    </span>
                    <h3>{selected.title}</h3>
                    <small>
                      Diperbarui: {formatWibDisplay(selected.updated_at)}
                    </small>
                  </div>
                  <span
                    className={`ov-chip ${selected.verified_by_pic ? "ok" : ""}`}
                  >
                    {selected.verified_by_pic
                      ? "Terverifikasi PIC"
                      : "Draf Menunggu Validasi PIC (G2)"}
                  </span>
                </div>
                <pre className="ov-agent-text">{selected.content}</pre>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
