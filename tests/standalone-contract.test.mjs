import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const capsule = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function read(relative) {
  return readFile(path.join(capsule, relative), "utf8");
}

async function readJson(relative) {
  return JSON.parse(await read(relative));
}

async function runScript(relative) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [relative], {
      cwd: capsule,
      env: process.env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("error", (error) =>
      resolve({ exitCode: null, error, stdout, stderr }),
    );
    child.once("close", (exitCode) => resolve({ exitCode, stdout, stderr }));
  });
}

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function verifyBuiltServer(dist) {
  const port = await unusedPort();
  const tempDbDir = mkdtempSync(path.join(os.tmpdir(), "pw-dist-smoke-"));
  const child = spawn(process.execPath, ["server.js"], {
    cwd: dist,
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      PW_DB_PATH: path.join(tempDbDir, "smoke.sqlite"),
      PW_SESSION_SECRET: "smoke-test-only-ephemeral-secret",
    },
    shell: false,
    stdio: "ignore",
    windowsHide: true,
  });
  let spawnError;
  child.once("error", (error) => {
    spawnError = error;
  });
  try {
    const deadline = Date.now() + 5000;
    let homeReady = false;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null) {
        throw new Error(`Built server exited early with ${child.exitCode}.`);
      }
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`, {
          signal: AbortSignal.timeout(500),
        });
        await response.body?.cancel();
        if (response.status === 200) {
          homeReady = true;
          break;
        }
      } catch {
        // Server may still be starting inside the bounded deadline.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!homeReady) {
      throw new Error("Built server did not pass HTTP smoke within 5 seconds.");
    }

    for (const route of ["/dashboard/overview/"]) {
      const pageRes = await fetch(`http://127.0.0.1:${port}${route}`, {
        signal: AbortSignal.timeout(2000),
      });
      const body = await pageRes.text();
      assert.equal(pageRes.status, 200, `Built server failed ${route}`);
      assert.match(body, /<meta\s+name="text-scale"\s+content="scale"/u);
    }
    const authRes = await fetch(`http://127.0.0.1:${port}/api/os/auth/me`, {
      signal: AbortSignal.timeout(2000),
    });
    assert.equal(authRes.status, 401);
    const authJson = await authRes.json();
    assert.equal(authJson?.error?.code, "UNAUTHORIZED");
  } finally {
    if (child.exitCode === null) child.kill();
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const onClose = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        child.off("close", onClose);
        resolve();
      }, 2000);
      child.once("close", onClose);
    });
    if (child.exitCode === null) child.kill("SIGKILL");
    rmSync(tempDbDir, { recursive: true, force: true });
  }
}

test("standalone contract owns complete lifecycle including real lint and typecheck", async () => {
  const contract = await readJson("project.contract.json");
  assert.equal(contract.schemaVersion, 1);
  assert.equal(contract.id, "corporate/properworks");
  assert.equal(contract.packageManager.name, "pnpm");
  assert.equal(contract.packageManager.lockfile, "pnpm-lock.yaml");
  assert.equal(contract.commands.install.program, "node");
  assert.equal(contract.commands.lint.program, "node");
  assert.equal(contract.commands.typecheck.program, "node");
  assert.equal(contract.commands.test.program, "node");
  assert.equal(contract.commands.build.program, "node");
  assert.equal(contract.commands.run.program, "node");
  assert.equal(contract.commands.deployDryRun.program, "node");
  assert.deepEqual(contract.artifacts, ["dist"]);
  assert.equal(contract.smoke.kind, "http");
  assert.equal(contract.smoke.host, "127.0.0.1");
  assert.equal(contract.smoke.port, 4174);
});

test("every test file runs through both package.json and the capsule contract", async () => {
  const testFiles = (await readdir(path.join(capsule, "tests")))
    .filter((name) => name.endsWith(".test.mjs"))
    .map((name) => `tests/${name}`)
    .sort();
  const registered = (args) =>
    args.filter((arg) => arg.endsWith(".test.mjs")).sort();

  const packageJson = await readJson("package.json");
  const contract = await readJson("project.contract.json");
  assert.deepEqual(registered(packageJson.scripts.test.split(" ")), testFiles);
  assert.deepEqual(registered(contract.commands.test.args), testFiles);
});

test("Docker deployment is pinned and uses exec-form lifecycle commands", async () => {
  const dockerfile = await read("Dockerfile");
  const pinnedImage =
    "node:24-alpine3.22@sha256:191c9f0080fcbbc6547a85dc0ff7988072214a355aabdc1d2ec55a7dae5eea8a";
  assert.equal(dockerfile.match(new RegExp(pinnedImage, "g"))?.length, 2);
  assert.match(dockerfile, /RUN \["node", "scripts\/install\.mjs"\]/u);
  assert.match(dockerfile, /RUN \["node", "scripts\/build\.mjs"\]/u);
  assert.match(
    dockerfile,
    /COPY --from=build --chown=node:node \/workspace\/dist\/ \.\//u,
  );
  assert.match(dockerfile, /ENV PW_DATA_DIR=\/data/u);
  assert.match(dockerfile, /VOLUME \["\/data"\]/u);
  assert.match(dockerfile, /USER node/u);
  assert.match(dockerfile, /CMD \["node", "server\.js"\]/u);
  assert.doesNotMatch(dockerfile, /\.\.\//u);
});

test("capsule lifecycle builds deterministically and dry-run detects tampering", async () => {
  const dist = path.join(capsule, "dist");
  const firstBuild = await runScript("scripts/build.mjs");
  assert.equal(firstBuild.exitCode, 0, firstBuild.stderr);
  try {
    await verifyBuiltServer(dist);
    const firstManifest = await read("dist/build-manifest.json");

    const deploy = await runScript("scripts/deploy-dry-run.mjs");
    assert.equal(deploy.exitCode, 0, deploy.stderr);
    assert.match(deploy.stdout, /no external write/u);

    await writeFile(path.join(dist, "undeclared.txt"), "unexpected\n");
    const undeclared = await runScript("scripts/deploy-dry-run.mjs");
    assert.notEqual(undeclared.exitCode, 0);
    assert.match(undeclared.stderr, /undeclared files/u);

    const restoredBuild = await runScript("scripts/build.mjs");
    assert.equal(restoredBuild.exitCode, 0, restoredBuild.stderr);
    await writeFile(path.join(dist, "index.html"), "tampered\n");
    const rejected = await runScript("scripts/deploy-dry-run.mjs");
    assert.notEqual(rejected.exitCode, 0);
    assert.match(rejected.stderr, /integrity mismatch/u);

    const secondBuild = await runScript("scripts/build.mjs");
    assert.equal(secondBuild.exitCode, 0, secondBuild.stderr);
    assert.equal(await read("dist/build-manifest.json"), firstManifest);
  } finally {
    await rm(path.join(dist, "undeclared.txt"), { force: true });
    const cleanBuild = await runScript("scripts/build.mjs");
    assert.equal(cleanBuild.exitCode, 0, cleanBuild.stderr);
  }
});
