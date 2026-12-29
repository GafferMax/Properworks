import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const capsule = join(dirname(fileURLToPath(import.meta.url)), "..");

const required = [
  "AGENTS.md",
  "README.md",
  "SECURITY.md",
  ".agents/HANDOFF.md",
  ".agents/DECISIONS.md",
  ".agents/CONTEXT.md",
  "docs/architecture.md",
  "docs/data.md",
  "docs/testing.md",
  "src/README.md",
  "src/server-app.mjs",
  "src/content/properworks.ts",
  "src/layouts/BaseLayout.astro",
  "src/styles/tokens.css",
  "src/styles/global.css",
  "src/styles/scroll.css",
  "src/scripts/main.ts",
  "src/scripts/scroll-engine.ts",
  "src/scripts/reveals.ts",
  "src/scripts/dashboard.ts",
  "src/scripts/motion-prefs.ts",
  "src/pages/index.astro",
  "src/pages/dashboard/index.astro",
  "src/pages/tentang/index.astro",
  "src/pages/layanan/index.astro",
  "src/pages/standar-proses/index.astro",
  "src/pages/paket/index.astro",
  "src/pages/reservasi/index.astro",
  "src/pages/edukasi/index.astro",
  "src/pages/sitemap.xml.ts",
  "tests/README.md",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "astro.config.mjs",
  "tsconfig.json",
  "biome.jsonc",
  "project.contract.json",
  ".dockerignore",
  ".gitignore",
  "Dockerfile",
  "scripts/pnpm.mjs",
  "scripts/install.mjs",
  "scripts/build.mjs",
  "scripts/deploy-dry-run.mjs",
  "server.js",
  "vercel.json",
  "public/favicon.svg",
  "public/robots.txt",
  "api/car-of-the-month",
  "api/events",
  "api/weather",
  "api/membership-signup-form.js",
  "api/space-rental-form.js",
  "public/fonts/NeuePlak-Regular.woff2",
  "public/fonts/NeuePlak-SemiBold.woff2",
  "public/fonts/NeuePlak-Bold.woff2",
  "public/videos/background-video-v2.mp4",
];

for (const relative of required) {
  test(`capsule path exists: ${relative}`, () => {
    assert.equal(existsSync(join(capsule, relative)), true, relative);
  });
}

test("background video stays light enough to play without freezing", () => {
  const { size } = statSync(
    join(capsule, "public/videos/background-video-v2.mp4"),
  );
  assert.ok(
    size <= 2_000_000,
    `14 s loop is ${size} bytes; above 2 MB it stops to buffer on slow mobile connections`,
  );
});

test("legacy captured root _astro snapshot is purged", () => {
  assert.equal(existsSync(join(capsule, "_astro")), false);
  assert.equal(existsSync(join(capsule, "_ext")), false);
});

test("SSOT content registry maps 50 unique site-wide studio image assets without duplicates", () => {
  const source = readFileSync(
    join(capsule, "src/content/properworks.ts"),
    "utf8",
  );
  const cotm = JSON.parse(
    readFileSync(join(capsule, "api/car-of-the-month"), "utf8"),
  );
  const imageMatches = [...source.matchAll(/src:\s*"(\/images\/[^"]+)"/gu)].map(
    (m) => m[1],
  );
  const allSlots = [...imageMatches, cotm.car.imageSrc];
  assert.equal(
    allSlots.length,
    50,
    `Expected 50 total slots, got ${allSlots.length}`,
  );
  assert.equal(
    new Set(allSlots).size,
    50,
    "All 50 image slots across pages + COTM must be 100% unique",
  );
  for (const imgUrl of allSlots) {
    const filePath = join(capsule, "public", imgUrl.replace(/^\/+/u, ""));
    assert.equal(
      existsSync(filePath),
      true,
      `Missing public image asset: ${imgUrl}`,
    );
  }

  // Verify every responsive srcset asset exists on disk and zero orphaned images exist in public/images/
  const dashboardSrc = readFileSync(
    join(capsule, "src/pages/dashboard/index.astro"),
    "utf8",
  );
  const allReferenced = new Set(allSlots);
  for (const match of `${source}\n${dashboardSrc}`.matchAll(
    /\/images\/[a-zA-Z0-9._-]+\.(?:webp|png|jpe?g)/gu,
  )) {
    allReferenced.add(match[0]);
    const filePath = join(capsule, "public", match[0].replace(/^\/+/u, ""));
    assert.equal(
      existsSync(filePath),
      true,
      `Missing referenced srcset image: ${match[0]}`,
    );
  }
  const diskImages = readdirSync(join(capsule, "public/images"));
  const orphaned = diskImages.filter(
    (name) => !allReferenced.has(`/images/${name}`),
  );
  assert.deepEqual(
    orphaned,
    [],
    `Found unreferenced orphaned images in public/images/: ${orphaned.join(", ")}`,
  );
});
