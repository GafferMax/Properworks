import { randomUUID } from "node:crypto";

import { nowIso } from "./time.mjs";

const SENSITIVE_KEY_RE = /password|secret|token|authorization/iu;

function sanitizeValue(value, depth = 0) {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const clean = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(key)) continue;
      clean[key] = sanitizeValue(entry, depth + 1);
    }
    return clean;
  }
  return value;
}

export function recordAudit(db, entry) {
  const id = randomUUID();
  const createdAt = nowIso();
  const safeMetadata =
    entry.metadata && typeof entry.metadata === "object"
      ? sanitizeValue(entry.metadata)
      : {};

  db.prepare(`
    INSERT INTO audit_logs (
      id, actor_user_id, actor_role, action, entity_type, entity_id, metadata_json, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    entry.actorUserId ?? null,
    entry.actorRole || "system",
    entry.action,
    entry.entityType,
    String(entry.entityId),
    JSON.stringify(safeMetadata),
    createdAt,
  );

  return id;
}

export function listAuditLogs(db, options = {}) {
  const rawLimit = Number.parseInt(String(options.limit ?? 50), 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), 200)
    : 50;

  return db
    .prepare(`
      SELECT
        a.id,
        a.actor_user_id,
        u.email AS actor_email,
        u.name AS actor_name,
        a.actor_role,
        a.action,
        a.entity_type,
        a.entity_id,
        a.metadata_json,
        a.created_at
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_user_id
      ORDER BY a.created_at DESC, a.rowid DESC
      LIMIT ?
    `)
    .all(limit);
}
