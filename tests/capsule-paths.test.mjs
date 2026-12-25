import assert from "node:assert/strict";
import { existsSync } from "node:fs";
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
  "tests/README.md",
  "package.json",
  "project.contract.json",
  ".dockerignore",
  ".gitignore",
  "Dockerfile",
  "scripts/install.mjs",
  "scripts/build.mjs",
  "scripts/deploy-dry-run.mjs",
  "server.js",
  "favicon.svg",
  "index.html",
  "about/index.html",
  "dashboard/index.html",
  "membership/index.html",
  "rent-the-space/index.html",
  "social-amenities/index.html",
  "upcoming-events/index.html",
  "vehicle-amenities/index.html",
  "api/car-of-the-month",
  "api/events",
  "api/weather",
  "fonts/NeuePlak-Regular.woff2",
  "fonts/NeuePlak-SemiBold.woff2",
  "fonts/NeuePlak-Bold.woff2",
  "videos/background-video.mp4",
  "images/01-pearl-768.webp",
  "images/01-pearl-1536.webp",
  "images/01-pearl-2304.webp",
  "images/02-jimny-768.webp",
  "images/02-jimny-1536.webp",
  "images/02-jimny-2304.webp",
  "images/03-rear-768.webp",
  "images/03-rear-1536.webp",
  "images/03-rear-2304.webp",
  "images/04-door-768.webp",
  "images/04-door-1536.webp",
  "images/04-door-2304.webp",
  "images/10-door-1280.webp",
  "images/10-door-1920.webp",
  "images/10-door-2560.webp",
  "images/11-innova-1280.webp",
  "images/11-innova-1920.webp",
  "images/11-innova-2560.webp",
  "images/12-bumper-1280.webp",
  "images/12-bumper-1920.webp",
  "images/12-bumper-2560.webp",
  "images/13-mercedes-1280.webp",
  "images/13-mercedes-1920.webp",
  "images/13-mercedes-2560.webp",
  "images/pw-bmw-polisher.png",
  "images/pw-masked-fender.png",
  "images/pw-graphite-door.png",
  "images/pw-tech-polishing.png",
  "images/pw-hand-coating.png",
  "_astro/logo.BK1cuTto.css",
  "_astro/layout.astro_astro_type_script_index_0_lang.RsnrELP9.js",
];

for (const relative of required) {
  test(`capsule path exists: ${relative}`, () => {
    assert.equal(existsSync(join(capsule, relative)), true, relative);
  });
}
