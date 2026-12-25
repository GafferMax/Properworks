import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const requiredFiles = [
  "index.html",
  "about/index.html",
  "dashboard/index.html",
  "membership/index.html",
  "rent-the-space/index.html",
  "social-amenities/index.html",
  "upcoming-events/index.html",
  "vehicle-amenities/index.html",
  "favicon.svg",
  "api/car-of-the-month",
  "api/events",
  "api/weather",
  "fonts/NeuePlak-Regular.woff2",
  "fonts/NeuePlak-SemiBold.woff2",
  "fonts/NeuePlak-Bold.woff2",
  "videos/background-video.mp4",
  "_astro/logo.BK1cuTto.css",
  "_astro/layout.astro_astro_type_script_index_0_lang.RsnrELP9.js",
  "_astro/background-main.astro_astro_type_script_index_0_lang.DVJC6Wx1.js",
  "_astro/client.5DLNK055.js",
  "_astro/weather-display.BPfRORyP.js",
  "_astro/events-list.DghGrph2.js",
  "_astro/membership-signup-form.B1OnrLh1.js",
  "_astro/space-rental-form.Dc-Wcitz.js",
  "server.js",
  "src/server-app.mjs",
];

const major = Number(process.versions.node.split(".")[0]);
if (major !== 24) {
  throw new Error(
    `Properworks capsule requires Node.js 24.x; received ${process.versions.node}.`,
  );
}

const manifest = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf8"),
);
for (const field of [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
]) {
  if (manifest[field] !== undefined) {
    throw new Error(
      `Dependency-free install forbids package.json field ${field}.`,
    );
  }
}

for (const relative of requiredFiles) {
  const info = await lstat(path.join(root, relative));
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error(`Required capsule runtime file is unsafe: ${relative}`);
  }
}

console.log(
  `Install verified: Node ${process.versions.node}, ${requiredFiles.length} capsule-owned runtime files.`,
);
