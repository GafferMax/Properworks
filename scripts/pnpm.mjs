#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const isWin = process.platform === "win32";
const result = isWin
  ? spawnSync("cmd.exe", ["/d", "/s", "/c", "pnpm", ...process.argv.slice(2)], {
      cwd: ROOT,
      stdio: "inherit",
      shell: false,
    })
  : spawnSync("pnpm", process.argv.slice(2), {
      cwd: ROOT,
      stdio: "inherit",
      shell: false,
    });
process.exit(result.status ?? 1);
