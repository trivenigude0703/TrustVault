import { spawn, spawnSync } from "child_process";
import fs from "fs";
import http from "http";
import path from "path";

const PORT = "3100";
const BASE_URL = `http://127.0.0.1:${PORT}`;
const dbDir = path.join(process.cwd(), ".trustvault-local-data", "e2e-pg");
const storageDir = path.join(process.cwd(), ".trustvault-local-storage", "e2e");

fs.rmSync(dbDir, { recursive: true, force: true });
fs.rmSync(storageDir, { recursive: true, force: true });

const env = {
  ...process.env,
  TRUSTVAULT_ALLOW_LOCAL_PG: "true",
  AUDIT_HMAC_SECRET: "trustvault-playwright-e2e-hmac-secret-32chars",
  TRUSTVAULT_LOCAL_DB_DIR: dbDir,
  TRUSTVAULT_LOCAL_STORAGE_DIR: storageDir,
  NEXT_PUBLIC_APP_URL: BASE_URL,
  MAX_UPLOAD_SIZE_BYTES: "10485760",
};

function waitForHealth(timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(`${BASE_URL}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve();
        retry();
      });
      req.on("error", retry);
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        return reject(new Error("Timed out waiting for Next.js server healthcheck"));
      }
      setTimeout(check, 400);
    };
    check();
  });
}

const server = spawn(
  process.execPath,
  [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", PORT, "-H", "127.0.0.1"],
  { env, stdio: "inherit" }
);

let exitCode = 1;
try {
  await waitForHealth();
  const pw = spawnSync(
    process.execPath,
    [path.join("node_modules", "@playwright", "test", "cli.js"), "test", "--no-deps"],
    { env: { ...env, PW_USE_EXTERNAL_SERVER: "1" }, stdio: "inherit" }
  );
  exitCode = pw.status ?? 1;
} finally {
  if (process.platform === "win32" && server.pid) {
    spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    server.kill("SIGKILL");
  }
}

process.exit(exitCode);
