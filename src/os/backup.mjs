import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, lstatSync, openSync, readSync } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
} from "node:fs/promises";
import path from "node:path";
import { DatabaseSync, backup } from "node:sqlite";

import { recordAudit } from "./audit.mjs";
import { OsError } from "./errors.mjs";
import { requirePermission } from "./rbac.mjs";
import { nowIso } from "./time.mjs";

const SQLITE_HEADER = Buffer.from("SQLite format 3\0", "ascii");
const BACKUP_FILENAME_RE = /^[a-zA-Z0-9._-]+\.sqlite$/u;
const REQUIRED_SCHEMA_TABLES = Object.freeze([
  "schema_migrations",
  "users",
  "sessions",
  "services",
  "audit_logs",
]);
const REQUIRED_V2_TABLES = Object.freeze([
  "customers",
  "vehicles",
  "bookings",
  "booking_contact_logs",
]);
const REQUIRED_V3_BOOKING_COLUMNS = Object.freeze([
  "referral_channel",
  "pickup_requested",
  "delivery_requested",
  "pickup_notes",
]);
const REQUIRED_V4_TABLES = Object.freeze([
  "work_orders",
  "invoices",
  "invoice_lines",
  "invoice_sequences",
  "payments",
]);
const REQUIRED_V7_WORK_ORDER_COLUMNS = Object.freeze([
  "arrival_scratches",
  "arrival_dents",
  "arrival_belongings",
  "arrival_recorded_by_user_id",
  "arrival_recorded_at",
]);
const REQUIRED_V5_TABLES = Object.freeze(["knowledge_articles", "agent_logs"]);

function formatFilenameTimestamp(date = new Date()) {
  const stamp = date.toISOString().replace(/[-:.]/gu, "");
  const suffix = randomBytes(2).toString("hex");
  return `${stamp}-${suffix}`;
}

export function resolveBackupDir(dbPath) {
  if (typeof dbPath !== "string" || !dbPath.trim() || dbPath === ":memory:") {
    throw new OsError(
      400,
      "BACKUP_UNSUPPORTED",
      "Backup hanya tersedia untuk database berbasis file.",
    );
  }
  return path.join(path.dirname(path.resolve(dbPath)), "backups");
}

function resolveBackupFile(dbPath, filename) {
  if (
    typeof filename !== "string" ||
    !BACKUP_FILENAME_RE.test(filename) ||
    filename.startsWith(".") ||
    filename.includes("..")
  ) {
    throw new OsError(
      400,
      "INVALID_BACKUP_FILENAME",
      "Nama file backup tidak valid.",
    );
  }
  const backupDir = resolveBackupDir(dbPath);
  const candidate = path.resolve(backupDir, filename);
  const rel = path.relative(backupDir, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel) || rel !== filename) {
    throw new OsError(
      400,
      "INVALID_BACKUP_FILENAME",
      "Lokasi file backup tidak diizinkan.",
    );
  }
  return { backupDir, filePath: candidate };
}

export function verifyBackupFile(filePath) {
  let info;
  try {
    info = lstatSync(filePath);
  } catch {
    throw new OsError(404, "BACKUP_NOT_FOUND", "File backup tidak ditemukan.");
  }
  if (!info.isFile() || info.isSymbolicLink() || info.size < 100) {
    throw new OsError(
      400,
      "INVALID_BACKUP",
      "File backup tidak valid atau rusak.",
    );
  }

  const headerBuf = Buffer.alloc(16);
  const fd = openSync(filePath, "r");
  try {
    const bytesRead = readSync(fd, headerBuf, 0, 16, 0);
    if (bytesRead < 16 || !headerBuf.equals(SQLITE_HEADER)) {
      throw new OsError(
        400,
        "INVALID_BACKUP",
        "Header file backup bukan format SQLite 3 yang valid.",
      );
    }
  } finally {
    closeSync(fd);
  }

  let roDb;
  try {
    roDb = new DatabaseSync(filePath, { readOnly: true });
    const checks = roDb.prepare("PRAGMA integrity_check").all();
    if (checks.length !== 1 || checks[0]?.integrity_check !== "ok") {
      throw new OsError(
        400,
        "INVALID_BACKUP",
        "Pemeriksaan integritas SQLite gagal pada file backup.",
      );
    }
    const tables = new Set(
      roDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => row.name),
    );
    for (const requiredTable of REQUIRED_SCHEMA_TABLES) {
      if (!tables.has(requiredTable)) {
        throw new OsError(
          400,
          "INVALID_BACKUP",
          "Skema Properworks OS tidak lengkap pada file backup.",
        );
      }
    }
    const migration = roDb
      .prepare("SELECT MAX(version) AS max_version FROM schema_migrations")
      .get();
    if (!migration || Number(migration.max_version) < 1) {
      throw new OsError(
        400,
        "INVALID_BACKUP",
        "Versi migrasi skema Properworks OS tidak valid pada file backup.",
      );
    }
    if (Number(migration.max_version) >= 2) {
      for (const requiredTable of REQUIRED_V2_TABLES) {
        if (!tables.has(requiredTable)) {
          throw new OsError(
            400,
            "INVALID_BACKUP",
            "Skema Properworks OS v2 tidak lengkap pada file backup.",
          );
        }
      }
    }
    if (Number(migration.max_version) >= 3) {
      const bookingCols = new Set(
        roDb
          .prepare("PRAGMA table_info(bookings)")
          .all()
          .map((row) => row.name),
      );
      for (const requiredCol of REQUIRED_V3_BOOKING_COLUMNS) {
        if (!bookingCols.has(requiredCol)) {
          throw new OsError(
            400,
            "INVALID_BACKUP",
            "Skema Properworks OS v3 tidak lengkap pada file backup.",
          );
        }
      }
    }
    if (Number(migration.max_version) >= 4) {
      for (const requiredTable of REQUIRED_V4_TABLES) {
        if (!tables.has(requiredTable)) {
          throw new OsError(
            400,
            "INVALID_BACKUP",
            "Skema Properworks OS v4 tidak lengkap pada file backup.",
          );
        }
      }
      const invoiceCols = new Set(
        roDb
          .prepare("PRAGMA table_info(invoices)")
          .all()
          .map((row) => row.name),
      );
      if (!invoiceCols.has("external_pos_reference")) {
        throw new OsError(
          400,
          "INVALID_BACKUP",
          "Kolom external_pos_reference hilang pada tabel invoices backup v4.",
        );
      }
      const activeIdx = roDb
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_invoices_active_wo'",
        )
        .get();
      if (!activeIdx) {
        throw new OsError(
          400,
          "INVALID_BACKUP",
          "Indeks unik aktif idx_invoices_active_wo hilang pada backup v4.",
        );
      }
    }
    if (Number(migration.max_version) >= 5) {
      for (const requiredTable of REQUIRED_V5_TABLES) {
        if (!tables.has(requiredTable)) {
          throw new OsError(
            400,
            "INVALID_BACKUP",
            "Skema Properworks OS v5 tidak lengkap pada file backup.",
          );
        }
      }
    }
    if (
      Number(migration.max_version) >= 6 &&
      !tables.has("customer_contact_logs")
    ) {
      throw new OsError(
        400,
        "INVALID_BACKUP",
        "Skema Properworks OS v6 tidak lengkap pada file backup.",
      );
    }
    if (Number(migration.max_version) >= 7) {
      const workOrderCols = new Set(
        roDb
          .prepare("PRAGMA table_info(work_orders)")
          .all()
          .map((row) => row.name),
      );
      if (
        REQUIRED_V7_WORK_ORDER_COLUMNS.some((col) => !workOrderCols.has(col))
      ) {
        throw new OsError(
          400,
          "INVALID_BACKUP",
          "Skema Properworks OS v7 tidak lengkap pada file backup.",
        );
      }
    }
  } catch (error) {
    if (error instanceof OsError) throw error;
    throw new OsError(
      400,
      "INVALID_BACKUP",
      "File backup SQLite tidak dapat dibaca atau rusak.",
    );
  } finally {
    roDb?.close();
  }
}

export async function createBackup(db, dbPath, actor) {
  requirePermission(actor, "backup:manage");

  const backupDir = resolveBackupDir(dbPath);
  await mkdir(backupDir, { recursive: true });

  const createdAt = nowIso();
  const filename = `properworks-backup-${formatFilenameTimestamp(new Date(createdAt))}.sqlite`;
  const targetPath = path.join(backupDir, filename);

  await backup(db, targetPath);
  const content = await readFile(targetPath);
  const sha256 = createHash("sha256").update(content).digest("hex");

  recordAudit(db, {
    actorUserId: actor.id,
    actorRole: actor.role,
    action: "backup.create",
    entityType: "backup",
    entityId: filename,
    metadata: { bytes: content.length, sha256 },
  });

  return {
    filename,
    bytes: content.length,
    sha256,
    createdAt,
  };
}

export async function listBackups(dbPath) {
  const backupDir = resolveBackupDir(dbPath);
  if (!existsSync(backupDir)) {
    return [];
  }

  const entries = await readdir(backupDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (!entry.isFile() || !BACKUP_FILENAME_RE.test(entry.name)) continue;
    const candidate = path.join(backupDir, entry.name);
    const info = await lstat(candidate);
    if (!info.isFile() || info.isSymbolicLink()) continue;
    results.push({
      filename: entry.name,
      bytes: info.size,
      createdAt: info.mtime.toISOString(),
    });
  }

  results.sort((a, b) => b.filename.localeCompare(a.filename));
  return results;
}

export async function restoreBackup({
  dbPath,
  filename,
  actor,
  reopen,
  closeCurrent,
}) {
  requirePermission(actor, "backup:manage");

  const { backupDir, filePath } = resolveBackupFile(dbPath, filename);
  verifyBackupFile(filePath);

  await mkdir(backupDir, { recursive: true });
  const resolvedDbPath = path.resolve(dbPath);
  const safetyBackup = `properworks-pre-restore-${formatFilenameTimestamp()}.sqlite`;
  const safetyPath = path.join(backupDir, safetyBackup);
  const stagedPath = `${resolvedDbPath}.restore-${randomBytes(4).toString("hex")}.tmp`;

  let closed = false;
  let safetyCreated = false;
  let swapped = false;
  try {
    closeCurrent();
    closed = true;

    if (existsSync(resolvedDbPath)) {
      await copyFile(resolvedDbPath, safetyPath);
      safetyCreated = true;
    }

    await copyFile(filePath, stagedPath);

    for (const suffix of ["-wal", "-shm"]) {
      const sidecar = `${resolvedDbPath}${suffix}`;
      if (existsSync(sidecar)) {
        await rm(sidecar, { force: true });
      }
    }

    await rename(stagedPath, resolvedDbPath);
    swapped = true;

    const reopenedDb = reopen();
    closed = false;

    const actorExists = reopenedDb
      .prepare("SELECT id FROM users WHERE id = ?")
      .get(actor.id);
    recordAudit(reopenedDb, {
      actorUserId: actorExists ? actor.id : null,
      actorRole: actor.role,
      action: "backup.restore",
      entityType: "backup",
      entityId: filename,
      metadata: {
        restoredFrom: filename,
        safetyBackup,
        actorEmail: actor.email,
      },
    });

    return {
      restoredFrom: filename,
      safetyBackup,
    };
  } catch (error) {
    await rm(stagedPath, { force: true }).catch(() => {});
    if (swapped && safetyCreated && existsSync(safetyPath)) {
      for (const suffix of ["-wal", "-shm"]) {
        const sidecar = `${resolvedDbPath}${suffix}`;
        if (existsSync(sidecar)) {
          await rm(sidecar, { force: true }).catch(() => {});
        }
      }
      await copyFile(safetyPath, resolvedDbPath).catch(() => {});
    }
    if (closed) {
      try {
        reopen();
      } catch {
        // Ignore reopen failure while rethrowing original error.
      }
    }
    throw error;
  }
}
