import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { hashPassword } from "./auth.mjs";
import { OsError } from "./errors.mjs";
import { SERVICE_WORKFLOWS } from "./operations-profile.mjs";
import { migrateDatabase } from "./schema.mjs";
import { nowIso } from "./time.mjs";

const capsuleRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

const DEMO_USERS = [
  {
    email: "owner@properworks.local",
    name: "Owner Demo (DATA DEMO — SINTETIS)",
    role: "owner",
  },
  {
    email: "staff@properworks.local",
    name: "Staf Frontdesk Demo (DATA DEMO — SINTETIS)",
    role: "staff",
  },
  {
    email: "tech@properworks.local",
    name: "Teknisi Workshop Demo (DATA DEMO — SINTETIS)",
    role: "technician",
  },
];

export const DEMO_SERVICES = [
  {
    code: "PW-WASH",
    name: "Premium Wash",
    category: "wash",
    defaultDurationMin: 120,
    estimatedPriceIdr: 250_000,
  },
  {
    code: "PW-DETAIL",
    name: "Detailing",
    category: "detailing",
    defaultDurationMin: 480,
    estimatedPriceIdr: 1_500_000,
  },
  {
    code: "PW-COAT",
    name: "Nano Ceramic Coating",
    category: "coating",
    defaultDurationMin: 1440,
    estimatedPriceIdr: 3_500_000,
  },
  {
    code: "PW-PPF",
    name: "Paint Protection Film (PPF)",
    category: "ppf",
    defaultDurationMin: 2880,
    estimatedPriceIdr: 12_000_000,
  },
];

function isDistDirectory(dirPath) {
  if (!dirPath) return false;
  const resolved = path.resolve(dirPath);
  return (
    path.basename(resolved) === "dist" ||
    existsSync(path.join(resolved, "build-manifest.json"))
  );
}

export function resolveDbPath(options = {}) {
  if (typeof options.dbPath === "string" && options.dbPath.trim()) {
    return options.dbPath.trim();
  }
  if (
    typeof process.env.PW_DB_PATH === "string" &&
    process.env.PW_DB_PATH.trim()
  ) {
    return process.env.PW_DB_PATH.trim();
  }

  const capsuleIsDist = isDistDirectory(capsuleRoot);
  const rootDirIsExternalDist =
    Boolean(options.rootDir) &&
    isDistDirectory(options.rootDir) &&
    path.dirname(path.resolve(options.rootDir)) !== capsuleRoot;

  const configuredDataDir =
    typeof process.env.PW_DATA_DIR === "string"
      ? process.env.PW_DATA_DIR.trim()
      : "";

  if (capsuleIsDist || rootDirIsExternalDist) {
    if (!configuredDataDir && process.env.NODE_ENV === "production") {
      throw new OsError(
        500,
        "DATA_DIR_REQUIRED",
        "PW_DATA_DIR or PW_DB_PATH must be set in production when running from dist/.",
      );
    }
    const baseDir =
      configuredDataDir || path.join(os.tmpdir(), "properworks-os");
    return path.join(baseDir, "properworks.sqlite");
  }

  const baseDir = configuredDataDir || path.join(capsuleRoot, "data");
  return path.join(baseDir, "properworks.sqlite");
}

export function withTransaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback errors if SQLite already rolled back.
    }
    throw error;
  }
}

const DRAFT_KNOWLEDGE_HEADER =
  "[DRAF CLIENT-REPORTED — Menunggu Validasi PIC pada G2]";

function buildSeededKnowledgeDrafts() {
  const workflowDrafts = [
    {
      slug: "sop-wash-workflow",
      workflow: SERVICE_WORKFLOWS.wash,
      title: "SOP Draf: Alur Premium Wash / Car Wash (7 Tahap)",
      note: "Layanan cuci yang tersedia saat ini fokus pada car wash / premium wash (bukan cuci reguler).",
    },
    {
      slug: "sop-coating-workflow",
      workflow: SERVICE_WORKFLOWS.coating,
      title: "SOP Draf: Alur Nano Ceramic Coating (5 Tahap)",
      note: "Ejaan merek produk dan dokumen syarat & ketentuan garansi belum diverifikasi pada G2; jangan sebut klaim merek/garansi resmi sebelum disahkan PIC.",
    },
    {
      slug: "sop-ppf-workflow",
      workflow: SERVICE_WORKFLOWS.ppf,
      title: "SOP Draf: Alur Paint Protection Film / PPF (5 Tahap)",
      note: "Dokumen syarat & ketentuan garansi belum diverifikasi pada G2; jangan sebut klaim merek/garansi resmi sebelum disahkan PIC.",
    },
  ].map(({ slug, workflow, title, note }) => {
    const stagesText = workflow.stages
      .map((stage, idx) => `${idx + 1}. ${stage}`)
      .join("\n");
    return {
      slug,
      category: "sop",
      title,
      content: `${DRAFT_KNOWLEDGE_HEADER}\nLayanan: ${workflow.label}\nSumber: jawaban klien 27 Des 2026 (belum sign-off G2).\n\nTahapan operasional aktual:\n${stagesText}\n\nCatatan: ${note}`,
      version: "0.1-draft",
    };
  });

  const valueFaq = {
    slug: "faq-value-keberatan-mahal",
    category: "faq",
    title: "Skrip Edukasi Nilai: Menjawab Keberatan 'Mahal'",
    content: `${DRAFT_KNOWLEDGE_HEADER}\nTopik: Menanggapi persepsi harga dianggap mahal.\n\nPanduan komunikasi faktual:\n- Jelaskan bahwa Properworks fokus pada layanan car wash / premium wash dengan tahapan terstruktur (bukan cuci reguler).\n- Tekankan kelengkapan alur pengerjaan dari checklist awal, perawatan detail per area kendaraan, hingga QC sebelum serah terima.\n- Sampaikan fakta bahwa seluruh perawatan wajib booking agar tim dapat menyiapkan bahan, alat, dan waktu pengerjaan secara terkendali.\n- Jangan mengarang diskon, harga resmi, durasi final, merek produk, maupun masa garansi sebelum disahkan PIC pada G2.`,
    version: "0.1-draft",
  };

  return [...workflowDrafts, valueFaq];
}

function seedKnowledgeDrafts(db) {
  const existing = db
    .prepare("SELECT COUNT(*) AS n FROM knowledge_articles")
    .get();
  if (existing && Number(existing.n) > 0) {
    return { seededKnowledge: false };
  }

  const timestamp = nowIso();
  return withTransaction(db, () => {
    const recheck = db
      .prepare("SELECT COUNT(*) AS n FROM knowledge_articles")
      .get();
    if (recheck && Number(recheck.n) > 0) {
      return { seededKnowledge: false };
    }
    const insert = db.prepare(`
      INSERT OR IGNORE INTO knowledge_articles (
        id, slug, category, title, content, version,
        verified_by_pic, active, updated_by_user_id, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 0, 1, NULL, ?, ?)
    `);
    for (const draft of buildSeededKnowledgeDrafts()) {
      insert.run(
        randomUUID(),
        draft.slug,
        draft.category,
        draft.title,
        draft.content,
        draft.version,
        timestamp,
        timestamp,
      );
    }
    return { seededKnowledge: true };
  });
}

export function seedDemoData(db) {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM users").get();
  if (existing && existing.n > 0) {
    seedKnowledgeDrafts(db);
    return { seeded: false };
  }

  const isProd = process.env.NODE_ENV === "production";
  const configuredPassword =
    typeof process.env.PW_DEMO_PASSWORD === "string"
      ? process.env.PW_DEMO_PASSWORD
      : "";
  if (isProd && configuredPassword.length < 10) {
    throw new OsError(
      500,
      "PROD_DEMO_SEED_BLOCKED",
      "Seed akun demo diblokir di mode produksi. Atur PW_DEMO_PASSWORD (min. 10 karakter) atau PW_SKIP_SEED=1.",
    );
  }
  const demoPassword = configuredPassword || "ProperworksDemo2026!";
  const timestamp = nowIso();

  const result = withTransaction(db, () => {
    const recheck = db.prepare("SELECT COUNT(*) AS n FROM users").get();
    if (recheck && recheck.n > 0) {
      return { seeded: false };
    }

    const insertUser = db.prepare(`
      INSERT INTO users (id, email, name, role, password_hash, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `);
    for (const user of DEMO_USERS) {
      insertUser.run(
        randomUUID(),
        user.email,
        user.name,
        user.role,
        hashPassword(demoPassword),
        timestamp,
        timestamp,
      );
    }

    const insertService = db.prepare(`
      INSERT OR IGNORE INTO services (
        id, code, name, category, default_duration_min,
        estimated_price_idr, price_verified, active, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)
    `);
    for (const service of DEMO_SERVICES) {
      insertService.run(
        randomUUID(),
        service.code,
        service.name,
        service.category,
        service.defaultDurationMin,
        service.estimatedPriceIdr,
        timestamp,
        timestamp,
      );
    }

    return { seeded: true };
  });

  seedKnowledgeDrafts(db);
  return result;
}

export function openDatabase(options = {}) {
  const resolvedPath = resolveDbPath(options);
  if (resolvedPath !== ":memory:") {
    mkdirSync(path.dirname(resolvedPath), { recursive: true, mode: 0o700 });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  if (resolvedPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }

  migrateDatabase(db);
  if (options.seed !== false && process.env.PW_SKIP_SEED !== "1") {
    seedDemoData(db);
  }
  return db;
}
