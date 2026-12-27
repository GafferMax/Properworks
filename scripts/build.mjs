import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");

if (path.dirname(output) !== root || path.basename(output) !== "dist") {
  throw new Error(
    "Refusing to build outside the capsule-owned dist directory.",
  );
}

await rm(output, { recursive: true, force: true });

const astroBuild =
  process.platform === "win32"
    ? spawnSync(
        "cmd.exe",
        ["/d", "/s", "/c", "pnpm", "exec", "astro", "build"],
        {
          cwd: root,
          stdio: "inherit",
          shell: false,
        },
      )
    : spawnSync("pnpm", ["exec", "astro", "build"], {
        cwd: root,
        stdio: "inherit",
        shell: false,
      });
if (astroBuild.status !== 0) {
  process.exit(astroBuild.status ?? 1);
}

// Stage dependency-free Node 24 runtime server + static API fixtures inside dist/
// Skipping api/*.js / api/*.mjs prevents shadowing Vercel Serverless Functions.
await mkdir(path.join(output, "src"), { recursive: true });
await mkdir(path.join(output, "api"), { recursive: true });

await copyFile(path.join(root, "server.js"), path.join(output, "server.js"));
await copyFile(
  path.join(root, "src", "server-app.mjs"),
  path.join(output, "src", "server-app.mjs"),
);

async function copyOsRuntime(sourceDir, targetDir) {
  await mkdir(targetDir, { recursive: true });
  const entries = await readdir(sourceDir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);
    const info = await lstat(sourcePath);
    if (info.isSymbolicLink()) {
      throw new Error(`OS runtime contains symlink: ${sourcePath}`);
    }
    if (info.isDirectory()) {
      await copyOsRuntime(sourcePath, targetPath);
    } else if (info.isFile() && entry.name.endsWith(".mjs")) {
      await copyFile(sourcePath, targetPath);
    }
  }
}

await copyOsRuntime(
  path.join(root, "src", "os"),
  path.join(output, "src", "os"),
);

const apiEntries = await readdir(path.join(root, "api"), {
  withFileTypes: true,
});
for (const entry of apiEntries.sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isFile()) continue;
  if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) continue;
  const sourcePath = path.join(root, "api", entry.name);
  const info = await lstat(sourcePath);
  if (info.isSymbolicLink()) {
    throw new Error(`API fixture contains symlink: api/${entry.name}`);
  }
  await copyFile(sourcePath, path.join(output, "api", entry.name));
}

await writeFile(
  path.join(output, "package.json"),
  `${JSON.stringify({ name: "properworks-runtime", private: true, type: "module" }, null, 2)}\n`,
  "utf8",
);

async function artifactFiles(directory, prefix = "") {
  const files = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((first, second) =>
    first.name.localeCompare(second.name),
  )) {
    const relative = path.posix.join(prefix, entry.name);
    const candidate = path.join(directory, entry.name);
    const info = await lstat(candidate);
    if (info.isSymbolicLink()) {
      throw new Error(`Build artifact contains a symbolic link: ${relative}`);
    }
    if (info.isDirectory()) {
      files.push(...(await artifactFiles(candidate, relative)));
    } else if (info.isFile() && relative !== "build-manifest.json") {
      const content = await readFile(candidate);
      files.push({
        path: relative,
        bytes: content.length,
        sha256: createHash("sha256").update(content).digest("hex"),
      });
    }
  }
  return files;
}

const files = await artifactFiles(output);
await writeFile(
  path.join(output, "build-manifest.json"),
  `${JSON.stringify({ schemaVersion: 1, files }, null, 2)}\n`,
  "utf8",
);
console.log(`Build complete: dist (${files.length} deterministic files).`);
