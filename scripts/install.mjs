import { spawnSync } from "node:child_process";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const requiredSourceFiles = [
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "astro.config.mjs",
  "tsconfig.json",
  "biome.jsonc",
  "server.js",
  "src/server-app.mjs",
  "src/os/db.mjs",
  "src/content/properworks.ts",
  "src/layouts/BaseLayout.astro",
  "src/layouts/OsLayout.astro",
  "src/pages/index.astro",
  "src/pages/dashboard/index.astro",
  "src/pages/tentang/index.astro",
  "src/pages/layanan/index.astro",
  "src/pages/standar-proses/index.astro",
  "src/pages/paket/index.astro",
  "src/pages/reservasi/index.astro",
  "src/pages/edukasi/index.astro",
  "src/pages/os/index.astro",
  "src/pages/sitemap.xml.ts",
  "public/favicon.svg",
  "public/robots.txt",
  "public/fonts/NeuePlak-Regular.woff2",
  "public/fonts/NeuePlak-SemiBold.woff2",
  "public/fonts/NeuePlak-Bold.woff2",
  "public/videos/background-video.mp4",
  "api/weather",
  "api/events",
  "api/car-of-the-month",
];

const major = Number(process.versions.node.split(".")[0]);
if (major !== 24) {
  throw new Error(
    `Properworks capsule requires Node.js 24.x; received ${process.versions.node}.`,
  );
}

for (const relative of requiredSourceFiles) {
  const info = await lstat(path.join(root, relative));
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error(`Required capsule source file is unsafe: ${relative}`);
  }
}

const installResult =
  process.platform === "win32"
    ? spawnSync(
        "cmd.exe",
        ["/d", "/s", "/c", "pnpm", "install", "--frozen-lockfile"],
        {
          cwd: root,
          stdio: "inherit",
          shell: false,
        },
      )
    : spawnSync("pnpm", ["install", "--frozen-lockfile"], {
        cwd: root,
        stdio: "inherit",
        shell: false,
      });
if (installResult.status !== 0) {
  process.exit(installResult.status ?? 1);
}

console.log(
  `Install verified: Node ${process.versions.node}, ${requiredSourceFiles.length} capsule source files, frozen lockfile synced.`,
);
