import { randomUUID } from "node:crypto";

import { recordAudit } from "./audit.mjs";
import { withTransaction } from "./db.mjs";
import { OsError } from "./errors.mjs";
import { requirePermission } from "./rbac.mjs";
import { nowIso } from "./time.mjs";

const KNOWLEDGE_CATEGORIES = new Set(["sop", "faq", "menu_price", "policy"]);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const SEARCH_STOPWORDS = new Set([
  "apa",
  "apakah",
  "ada",
  "atau",
  "bagaimana",
  "berapa",
  "bisa",
  "cek",
  "dan",
  "dari",
  "dengan",
  "di",
  "dong",
  "info",
  "ini",
  "itu",
  "kapan",
  "ke",
  "mana",
  "mau",
  "mohon",
  "nya",
  "pada",
  "saja",
  "siapa",
  "sudah",
  "tanya",
  "tentang",
  "tolong",
  "untuk",
  "yang",
  "ya",
]);

function escapeLike(value) {
  return value.replace(/[\\%_]/gu, "\\$&");
}

function normalizeText(
  raw,
  label,
  { required = false, minLen = 0, maxLen = 4000 } = {},
) {
  if (raw === undefined || raw === null) {
    if (required) {
      throw new OsError(400, "INVALID_INPUT", `${label} wajib diisi.`);
    }
    return "";
  }
  if (typeof raw !== "string") {
    throw new OsError(400, "INVALID_INPUT", `${label} tidak valid.`);
  }
  const trimmed = raw.trim();
  if (required && !trimmed) {
    throw new OsError(400, "INVALID_INPUT", `${label} wajib diisi.`);
  }
  if (trimmed && trimmed.length < minLen) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      `${label} minimal ${minLen} karakter.`,
    );
  }
  if (trimmed.length > maxLen) {
    throw new OsError(
      400,
      "INVALID_INPUT",
      `${label} maksimal ${maxLen} karakter.`,
    );
  }
  return trimmed;
}

function mapKnowledgeRow(row) {
  return {
    id: row.id,
    slug: row.slug,
    category: row.category,
    title: row.title,
    content: row.content,
    version: row.version,
    verified_by_pic: row.verified_by_pic === 1,
    active: row.active === 1,
    updated_by_user_id: row.updated_by_user_id ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function isUniqueConstraintError(error) {
  return (
    error instanceof Error &&
    /UNIQUE constraint failed/iu.test(error.message || "")
  );
}

export function listKnowledge(db, actor, filter = {}) {
  requirePermission(actor, "knowledge:read");

  const conditions = [];
  const params = [];

  if (typeof filter.category === "string" && filter.category.trim()) {
    const category = filter.category.trim().toLowerCase();
    if (!KNOWLEDGE_CATEGORIES.has(category)) {
      throw new OsError(
        400,
        "INVALID_CATEGORY",
        "Kategori knowledge harus sop, faq, menu_price, atau policy.",
      );
    }
    conditions.push("category = ?");
    params.push(category);
  }

  if (filter.activeOnly === true) {
    conditions.push("active = 1");
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const rows = db
    .prepare(`
      SELECT *
      FROM knowledge_articles
      ${whereClause}
      ORDER BY active DESC, category ASC, title ASC
      LIMIT 200
    `)
    .all(...params);

  return rows.map(mapKnowledgeRow);
}

function tokenizeQuery(query) {
  const cleaned = String(query ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/gu, " ")
    .split(/[\s-]+/u)
    .map((tok) => tok.trim())
    .filter((tok) => tok.length >= 2 && !SEARCH_STOPWORDS.has(tok));
  return Array.from(new Set(cleaned)).slice(0, 8);
}

export function searchKnowledge(db, actor, query, options = {}) {
  requirePermission(actor, "knowledge:read");
  if (typeof query !== "string" || !query.trim()) {
    return [];
  }

  let categoryClause = "";
  const categoryParams = [];
  if (typeof options.category === "string" && options.category.trim()) {
    const category = options.category.trim().toLowerCase();
    if (!KNOWLEDGE_CATEGORIES.has(category)) {
      throw new OsError(
        400,
        "INVALID_CATEGORY",
        "Kategori knowledge harus sop, faq, menu_price, atau policy.",
      );
    }
    categoryClause = "AND category = ?";
    categoryParams.push(category);
  }

  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) {
    return [];
  }

  const orClauses = tokens
    .map(
      () =>
        "(LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(content) LIKE ? ESCAPE '\\' OR LOWER(slug) LIKE ? ESCAPE '\\')",
    )
    .join(" OR ");
  const params = [...categoryParams];
  for (const token of tokens) {
    const pattern = `%${escapeLike(token)}%`;
    params.push(pattern, pattern, pattern);
  }

  const rows = db
    .prepare(`
      SELECT *
      FROM knowledge_articles
      WHERE active = 1
        ${categoryClause}
        AND (${orClauses})
      ORDER BY verified_by_pic DESC, updated_at DESC
      LIMIT 50
    `)
    .all(...params);

  const ranked = rows
    .map((row) => {
      const titleLower = row.title.toLowerCase();
      const slugLower = row.slug.toLowerCase();
      const contentLower = row.content.toLowerCase();
      let matchedTokens = 0;
      let score = 0;
      for (const token of tokens) {
        let hit = false;
        if (titleLower.includes(token)) {
          score += 5;
          hit = true;
        }
        if (slugLower.includes(token)) {
          score += 3;
          hit = true;
        }
        if (contentLower.includes(token)) {
          score += 1;
          hit = true;
        }
        if (hit) matchedTokens += 1;
      }
      return { row, matchedTokens, score };
    })
    .filter((item) => {
      if (tokens.length <= 2) {
        return item.matchedTokens === tokens.length;
      }
      return item.matchedTokens >= Math.max(2, Math.ceil(tokens.length * 0.6));
    })
    .sort((a, b) => {
      if (b.matchedTokens !== a.matchedTokens) {
        return b.matchedTokens - a.matchedTokens;
      }
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return b.row.updated_at.localeCompare(a.row.updated_at);
    });

  return ranked.slice(0, 10).map((item) => mapKnowledgeRow(item.row));
}

export function createKnowledge(db, actor, input = {}) {
  requirePermission(actor, "knowledge:write");

  const slug = normalizeText(input.slug, "Slug artikel", {
    required: true,
    minLen: 3,
    maxLen: 80,
  }).toLowerCase();
  if (!SLUG_RE.test(slug)) {
    throw new OsError(
      400,
      "INVALID_SLUG",
      "Slug hanya boleh huruf kecil, angka, dan tanda hubung (contoh: sop-coating-qc).",
    );
  }

  const category =
    typeof input.category === "string"
      ? input.category.trim().toLowerCase()
      : "";
  if (!KNOWLEDGE_CATEGORIES.has(category)) {
    throw new OsError(
      400,
      "INVALID_CATEGORY",
      "Kategori knowledge harus sop, faq, menu_price, atau policy.",
    );
  }

  const title = normalizeText(input.title, "Judul artikel", {
    required: true,
    minLen: 3,
    maxLen: 180,
  });
  const content = normalizeText(input.content, "Isi artikel", {
    required: true,
    minLen: 5,
    maxLen: 12000,
  });
  const version = normalizeText(input.version, "Versi artikel", {
    required: true,
    minLen: 1,
    maxLen: 32,
  });
  const verifiedByPic = input.verifiedByPic === true ? 1 : 0;

  try {
    return withTransaction(db, () => {
      const id = randomUUID();
      const timestamp = nowIso();
      db.prepare(`
        INSERT INTO knowledge_articles (
          id, slug, category, title, content, version,
          verified_by_pic, active, updated_by_user_id, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `).run(
        id,
        slug,
        category,
        title,
        content,
        version,
        verifiedByPic,
        actor.id,
        timestamp,
        timestamp,
      );

      recordAudit(db, {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "knowledge.create",
        entityType: "knowledge_article",
        entityId: id,
        metadata: {
          slug,
          category,
          version,
          verifiedByPic: verifiedByPic === 1,
        },
      });

      const created = db
        .prepare("SELECT * FROM knowledge_articles WHERE id = ?")
        .get(id);
      return mapKnowledgeRow(created);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new OsError(
        409,
        "SLUG_EXISTS",
        "Slug artikel knowledge sudah digunakan.",
      );
    }
    throw error;
  }
}

export function updateKnowledge(db, actor, id, patch = {}) {
  requirePermission(actor, "knowledge:write");

  if (typeof id !== "string" || !id.trim()) {
    throw new OsError(400, "INVALID_ID", "ID artikel knowledge tidak valid.");
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare("SELECT * FROM knowledge_articles WHERE id = ?")
      .get(id.trim());
    if (!existing) {
      throw new OsError(
        404,
        "KNOWLEDGE_NOT_FOUND",
        "Artikel knowledge tidak ditemukan.",
      );
    }

    const nextTitle =
      patch.title !== undefined
        ? normalizeText(patch.title, "Judul artikel", {
            required: true,
            minLen: 3,
            maxLen: 180,
          })
        : existing.title;
    const nextContent =
      patch.content !== undefined
        ? normalizeText(patch.content, "Isi artikel", {
            required: true,
            minLen: 5,
            maxLen: 12000,
          })
        : existing.content;
    const nextVersion =
      patch.version !== undefined
        ? normalizeText(patch.version, "Versi artikel", {
            required: true,
            minLen: 1,
            maxLen: 32,
          })
        : existing.version;
    const nextVerified =
      patch.verifiedByPic !== undefined
        ? patch.verifiedByPic === true
          ? 1
          : 0
        : existing.verified_by_pic;
    const nextActive =
      patch.active !== undefined
        ? patch.active === true
          ? 1
          : 0
        : existing.active;

    const timestamp = nowIso();
    db.prepare(`
      UPDATE knowledge_articles
      SET title = ?,
          content = ?,
          version = ?,
          verified_by_pic = ?,
          active = ?,
          updated_by_user_id = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      nextTitle,
      nextContent,
      nextVersion,
      nextVerified,
      nextActive,
      actor.id,
      timestamp,
      existing.id,
    );

    recordAudit(db, {
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "knowledge.update",
      entityType: "knowledge_article",
      entityId: existing.id,
      metadata: {
        slug: existing.slug,
        version: nextVersion,
        verifiedByPic: nextVerified === 1,
        active: nextActive === 1,
      },
    });

    const updated = db
      .prepare("SELECT * FROM knowledge_articles WHERE id = ?")
      .get(existing.id);
    return mapKnowledgeRow(updated);
  });
}
