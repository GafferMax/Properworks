import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createRequestHandler } from "./src/server-app.mjs";

const baseDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(baseDir, "dist");
const rootDir = existsSync(path.join(distDir, "index.html"))
  ? distDir
  : baseDir;

const host = process.env.HOST || "127.0.0.1";
const port = Number.parseInt(process.env.PORT || "4174", 10);

const handler = createRequestHandler(rootDir);
const server = http.createServer((req, res) => {
  Promise.resolve(handler(req, res)).catch((err) => {
    console.error("Properworks server error:", err?.message || err);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    }
    res.end("Internal Server Error");
  });
});

server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.requestTimeout = 30_000;

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down Properworks server...`);
  server.close(() => {
    handler.close?.();
    process.exit(0);
  });
  setTimeout(() => {
    handler.close?.();
    process.exit(1);
  }, 5000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.listen(port, host, () => {
  console.log(
    `Properworks capsule server listening on http://${host}:${port} (root: ${rootDir})`,
  );
});
