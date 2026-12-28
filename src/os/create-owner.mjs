/**
 * Creates the first owner account on a new installation.
 * Run on the server: node src/os/create-owner.mjs
 * An owner who forgot the password sets a new one with: node src/os/create-owner.mjs --reset
 * Values come from PW_OWNER_EMAIL, PW_OWNER_NAME and PW_OWNER_PASSWORD, or are asked for.
 * --reset does not use the name.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

import { insertUser, replacePassword } from "./auth.mjs";
import {
  DEMO_SERVICES,
  openDatabase,
  resolveDbPath,
  withTransaction,
} from "./db.mjs";
import { OsError } from "./errors.mjs";
import { nowIso } from "./time.mjs";

/** Adds missing base services without a price: real prices come from the owner. */
function ensureBaseServices(db) {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO services (
      id, code, name, category, default_duration_min,
      estimated_price_idr, price_verified, active, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, 0, 0, 1, ?, ?)
  `);
  const timestamp = nowIso();
  let created = 0;
  for (const service of DEMO_SERVICES) {
    created += Number(
      insert.run(
        randomUUID(),
        service.code,
        service.name,
        service.category,
        service.defaultDurationMin,
        timestamp,
        timestamp,
      ).changes,
    );
  }
  return created;
}

export function createFirstOwner(db, { email, name, password }) {
  return withTransaction(db, () => {
    if (db.prepare("SELECT COUNT(*) AS n FROM users").get().n > 0) {
      throw new OsError(
        409,
        "OWNER_EXISTS",
        "Sudah ada akun di database ini. Tambahkan akun lain dari menu Pengaturan. Jika owner lupa kata sandi, jalankan perintah ini dengan --reset.",
      );
    }
    const user = insertUser(db, { email, name, password, role: "owner" });
    return { user, servicesCreated: ensureBaseServices(db) };
  });
}

export function resetOwnerPassword(db, { email, password }) {
  const target = db
    .prepare(
      "SELECT id, email, role FROM users WHERE email = ? AND role = 'owner' AND active = 1",
    )
    .get(email.trim().toLowerCase());
  if (!target) {
    throw new OsError(
      404,
      "OWNER_NOT_FOUND",
      "Tidak ada akun owner aktif dengan email itu.",
    );
  }
  return { email: target.email, ...replacePassword(db, target, password) };
}

async function askMissing(values, askName) {
  // Without a terminal the questions would end unanswered and look like a success.
  if (!process.stdin.isTTY) {
    throw new Error(
      `Jalankan di terminal interaktif (docker exec -it), atau isi PW_OWNER_EMAIL, ${askName ? "PW_OWNER_NAME, " : ""}dan PW_OWNER_PASSWORD.`,
    );
  }
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = readline.createInterface({
    input: process.stdin,
    output,
    terminal: true,
  });
  const closed = new Promise((_resolve, reject) => {
    prompt.once("close", () =>
      reject(new Error("Dibatalkan. Tidak ada yang diubah.")),
    );
  });
  closed.catch(() => {}); // Closing after the last answer is normal.
  const ask = (question) => Promise.race([prompt.question(question), closed]);
  try {
    const email = values.email || (await ask("Email owner: "));
    const name = values.name || (askName ? await ask("Nama owner: ") : "");
    if (values.password) return { email, name, password: values.password };
    process.stdout.write("Kata sandi (tidak ditampilkan): ");
    hidden = true;
    const password = await ask("");
    process.stdout.write("\nUlangi kata sandi: ");
    const repeated = await ask("");
    process.stdout.write("\n");
    if (password !== repeated) {
      throw new OsError(400, "PASSWORD_MISMATCH", "Kata sandi tidak sama.");
    }
    return { email, name, password };
  } finally {
    prompt.close();
  }
}

async function main(args) {
  const reset = args[0] === "--reset";
  if (args.length > (reset ? 1 : 0)) {
    throw new Error(
      "Perintah tidak dikenal. Pakai tanpa tambahan untuk owner pertama, atau --reset untuk mengganti kata sandi owner.",
    );
  }
  if (reset && !existsSync(resolveDbPath())) {
    throw new Error(
      `Database tidak ditemukan: ${path.resolve(resolveDbPath())}. Pakai PW_DATA_DIR atau PW_DB_PATH yang sama dengan server.`,
    );
  }
  const fromEnv = {
    email: process.env.PW_OWNER_EMAIL,
    name: process.env.PW_OWNER_NAME,
    password: process.env.PW_OWNER_PASSWORD,
  };
  const complete = fromEnv.email && fromEnv.password && (reset || fromEnv.name);
  const values = complete ? fromEnv : await askMissing(fromEnv, !reset);
  const db = openDatabase({ seed: false });
  try {
    if (reset) {
      const { email } = resetOwnerPassword(db, values);
      process.stdout.write(
        `Kata sandi owner diganti: ${email}\nSemua perangkat yang memakai akun ini sudah dikeluarkan.\n`,
      );
      return;
    }
    const { user, servicesCreated } = createFirstOwner(db, values);
    process.stdout.write(
      `Akun owner dibuat: ${user.email}\nLayanan dasar ditambahkan: ${servicesCreated}. Atur harga di menu Pengaturan sebelum menerima pekerjaan.\n`,
    );
  } finally {
    db.close();
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
